/* Owner's aggregate reports. No raw session or user objects are rendered. */
(function () {
    'use strict';
    const S = window.AdminStatistics;
    const byId = id => document.getElementById(id);
    const language = window.AdminStatsLanguage;
    const { t } = language;
    let number, dates, time;

    function updateFormatters() {
        number = new Intl.NumberFormat(language.locale, { maximumFractionDigits: 2 });
        dates = new Intl.DateTimeFormat(language.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        time = new Intl.DateTimeFormat(language.locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
    }
    updateFormatters();

    // Capture only fixed labels before rendering. Names, titles and statistics are
    // rendered separately and are never passed to a translation service.
    function bindLabels() {
        const sections = document.querySelectorAll('#tab-analytics, #view-analytics, #onlineSection, .stats-grid');
        const staticLabels = [];
        for (const section of sections) {
            const nodes = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
            while (nodes.nextNode()) {
                const node = nodes.currentNode;
                const text = node.data.trim();
                if (!text || node.parentElement.closest('#allVisitorsList, #onlineTableBody, .admin-collapse-label, #reportRangeHint')) continue;
                const source = node.data;
                staticLabels.push(() => { node.data = source.replace(text, () => t(text)); });
            }
            for (const node of [section, ...section.querySelectorAll('[aria-label]')]) {
                const text = node.getAttribute('aria-label');
                if (text && !node.hasAttribute('data-report-language')) {
                    staticLabels.push(() => node.setAttribute('aria-label', t(text)));
                }
            }
        }
        return () => {
            for (const section of sections) section.lang = language.code;
            for (const apply of staticLabels) apply();
            for (const btn of document.querySelectorAll('[data-report-language]')) {
                btn.setAttribute('aria-pressed', String(btn.dataset.reportLanguage === language.code));
            }
        };
    }

    const sourceTitles = { analyticsSessions: 'посещения', usageCounters: 'действия', webVitals: 'качество' };
    const tabs = {
        audience: {
            cards: [['views', 'Открытия страниц'], ['visits', 'Визиты'], ['accounts', 'Аккаунты'], ['browsers', 'Гостевые профили']],
            help: [
                'Открытие — одна загрузка страницы при видимой вкладке. Последовательные открытия с одного профиля объединяются в визит. После 30 минут без активности начинается новый визит.',
                'Вернулись — аккаунты, которые открывали сайт и в предыдущем, и в выбранном периоде. На карте активности показана сумма открытий в каждый трёхчасовой интервал по Москве.',
                'Время на странице — среднее по открытиям, включая короткие. Старые записи могут включать время в фоновой вкладке.'
            ]
        },
        materials: {
            cards: [['topicViews', 'Открытия тем'], ['engaged', 'На экране от 15 с'], ['topicDuration', 'Время на тему'], ['bookmarkAdd', 'В закладки']],
            help: [
                'Переход к другой теме в том же конспекте учитывается отдельно от загрузки страницы. Показ продолжающейся темы в новый день учитывается один раз. Обновление интерфейса не добавляет открытий.',
                'Время на тему — сумма секунд показа тем на переднем плане, делённая на число их открытий. Отдельно считаются показы от 15 секунд. Это признак интереса, он не подтверждает, что тему дочитали.',
                'Названия берутся из текущих публичных конспектов. Если материал переименован или удалён, прежнее название может быть недоступно.'
            ]
        },
        study: {
            cards: [['studyStart', 'Начали занятия'], ['studyFinish', 'Завершили'], ['studyAnswer', 'Оценили карточек'], ['studyResume', 'Возобновили']],
            help: [
                'Начало считается после открытия первой карточки нового занятия. Завершение — после оценки последней карточки. Продолжение ранее сохранённого занятия считается отдельно.',
                'Карточку можно оценить несколько раз, а занятие можно начать и закончить в разные дни. Числа описывают действия за период. Тексты ответов и оценки учеников в эти отчёты не входят.'
            ]
        },
        actions: {
            cards: [['searches', 'Поиски'], ['opened', 'Переходы'], ['empty', 'Без результатов'], ['formulas', 'Поиски формул']],
            help: [
                'Учитывается выдача, которая оставалась на экране не меньше 1,1 секунды, либо выбор результата. Текст запроса не передаётся. Ошибки загрузки поиска отделены от пустой выдачи.',
                'Область и тип запроса — два разреза одних поисков. Переход отмечается при выборе результата. Для главной страницы считаются нажатия на карточки общедоступных материалов.',
                'Скачивание и печать учитываются при передаче готового PDF браузеру. Сохранение файла на диск или печать на принтере браузер не подтверждает.'
            ]
        },
        quality: {
            cards: [['lcp', 'Контент · LCP'], ['inp', 'Отклик · INP'], ['cls', 'Сдвиги · CLS'], ['navigationMs', 'Загрузка']],
            help: [
                'Для каждого показателя выбран 75-й процентиль. У трёх из четырёх замеров значение не выше указанного. Чем меньше, тем лучше.',
                'LCP — время до появления крупного элемента. INP — оценка задержки отклика. CLS — величина сдвигов макета. Загрузка — время до завершения загрузки документа.',
                'Это выборка из браузеров, поддерживающих соответствующие измерения. Отсутствие взаимодействия не считается нулевой задержкой. Предыдущая версия замеров фиксировала только начало просмотра.'
            ]
        }
    };

    function duration(seconds) {
        if (seconds == null) return '—';
        const s = Math.round(seconds);
        if (s < 60) return s + t(' с');
        if (s < 3600) return Math.floor(s / 60) + t(' мин') + (s % 60 ? ' ' + s % 60 + t(' с') : '');
        const min = Math.floor(s / 60) % 60;
        return Math.floor(s / 3600) + t(' ч') + (min ? ' ' + min + t(' мин') : '');
    }

    function display(key, value) {
        if (value == null) return '—';
        if (key === 'duration' || key === 'topicDuration' || key === 'seconds') return duration(value);
        if (key === 'cls') return value.toLocaleString(language.locale, { maximumFractionDigits: 4 });
        if (key in S.VITALS) return value >= 1000 ? number.format(value / 1000) + t(' с') : number.format(value) + t(' мс');
        return number.format(value);
    }

    function dateLabel(day) { return dates.format(new Date(S.isoDay(day) + 'T00:00:00Z')).replace(/\.$/, ''); }
    function dateRange(from, to) {
        if (from === to) return dateLabel(to);
        const first = S.isoDay(from), last = S.isoDay(to);
        if (first.slice(0, 7) === last.slice(0, 7)) return Number(first.slice(-2)) + '–' + dateLabel(to);
        return dateLabel(from) + ' – ' + dateLabel(to);
    }

    function el(name, classes, text) {
        const node = document.createElement(name);
        if (classes) node.className = classes;
        if (text != null) node.textContent = t(text);
        return node;
    }
    function panel(title, wide = false) {
        const node = el('section', 'rp-panel' + (wide ? ' rp-wide' : ''));
        node.append(el('h3', '', title));
        return node;
    }
    function empty(parent, message = 'Нет измерений за этот период') {
        parent.append(el('p', 'rp-empty', message));
        return parent;
    }
    function breakdown(title, values, names) {
        const node = panel(title);
        const rows = Object.entries(values).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
        if (!rows.length) return empty(node);
        const total = rows.reduce((sum, item) => sum + item[1], 0);
        for (const [key, value] of rows) {
            const row = el('div', 'rp-split');
            const percent = value / total * 100;
            const label = el('span', '', names[key]);
            const count = el('strong', '', number.format(value));
            count.append(el('small', '', Math.round(percent) + '%'));
            const indicator = el('div', 'rp-track');
            indicator.style.setProperty('--share', percent + '%');
            row.append(label, count, indicator);
            node.append(row);
        }
        return node;
    }
    function list(title, entries) {
        const node = panel(title);
        if (entries.every(([, value]) => value == null)) return empty(node);
        const pairs = el('dl', 'rp-list');
        for (const [label, value] of entries) {
            const pair = el('div');
            pair.append(el('dt', '', label), el('dd', '', value ?? '—'));
            pairs.append(pair);
        }
        node.append(pairs);
        return node;
    }

    // Collapse long tables, never hide columns behind horizontal page scrolling.
    function table(title, columns, rows, wide = false) {
        const node = panel(title, wide);
        if (!rows.length) return empty(node);
        const grid = el('table', 'rp-table');
        grid.setAttribute('aria-label', t(title));
        const head = grid.createTHead().insertRow();
        for (const label of columns) {
            const th = el('th', '', label);
            th.scope = 'col';
            head.append(th);
        }
        const body = grid.createTBody();
        for (const [i, values] of rows.entries()) {
            const tr = body.insertRow();
            tr.hidden = i >= 7;
            for (const [j, value] of values.entries()) {
                const cell = el(j === 0 ? 'th' : 'td');
                if (j === 0) cell.scope = 'row';
                cell.dataset.label = t(columns[j]);
                if (value instanceof Node) cell.append(value);
                else cell.textContent = t(value ?? '—');
                tr.append(cell);
            }
        }
        node.append(grid);
        if (rows.length > 7) {
            const more = el('button', 'rp-more', t('Показать все ({count})', { count: number.format(rows.length) }));
            more.type = 'button';
            more.setAttribute('aria-expanded', 'false');
            more.addEventListener('click', () => {
                const reveal = more.getAttribute('aria-expanded') === 'false';
                [...body.rows].slice(7).forEach(row => { row.hidden = !reveal; });
                more.setAttribute('aria-expanded', String(reveal));
                more.textContent = reveal ? t('Свернуть') : t('Показать все ({count})', { count: number.format(rows.length) });
                if (!reveal) node.scrollIntoView({ block: 'nearest' });
            });
            node.append(more);
        }
        return node;
    }

    function activityMap(report) {
        const node = panel('Когда открывают сайт', true);
        const peak = Math.max(...report.week.flat());
        if (!peak) return empty(node);
        const heat = el('table', 'rp-heat');
        heat.setAttribute('aria-label', t('Открытия по дням недели и трёхчасовым интервалам, МСК'));
        const heading = heat.createTHead().insertRow();
        heading.append(el('th', '', 'МСК'));
        const hour = i => String(i * 3).padStart(2, '0');
        for (let i = 0; i < 8; i++) {
            const th = el('th', '', hour(i));
            th.scope = 'col';
            heading.append(th);
        }
        const compact = new Intl.NumberFormat(language.locale, { notation: 'compact', maximumFractionDigits: 0 });
        const body = heat.createTBody();
        report.week.forEach((blocks, day) => {
            const row = body.insertRow();
            const th = el('th', '', S.WEEK[day]);
            th.scope = 'row';
            row.append(th);
            blocks.forEach((count, i) => {
                const cell = row.insertCell();
                const value = el('span', '', count ? (count < 1000 ? count : compact.format(count)) : '·');
                cell.title = t(S.WEEK[day]) + ', ' + hour(i) + ':00–' + hour(i + 1) + ':00 · ' + number.format(count);
                cell.setAttribute('aria-label', cell.title);
                value.style.setProperty('--intensity', Math.round(count / peak * 35) + '%');
                if (count === peak) value.classList.add('is-peak');
                cell.append(value);
            });
        });
        node.append(heat, el('p', 'rp-caption', 'Открытия за три часа, начиная с указанного времени.'));
        return node;
    }

    function panels(tab, report, catalog) {
        const m = report.metrics;
        const value = (key, obj = m) => display(key, obj[key]);
        const actions = (title, keys) => list(title, keys.map(k => [S.ACTIONS[k], m[k] == null ? null : value(k)]));
        const metricTable = (title, label, rows, names, fields, wide = false) =>
            table(title, [label, ...Object.values(fields)], rows.map(r => [names[r.key], ...Object.keys(fields).map(k => value(k, r))]), wide);
        if (tab === 'audience') {
            const peak = Math.max(...report.hours);
            const hour = String(report.hours.indexOf(peak)).padStart(2, '0');
            return [
                list('Посещаемость', [
                    ['Страниц за визит', value('pagesPerVisit')], ['Время на странице', value('duration')],
                    ...(report.start === report.end ? [] : [['Заходили в разные дни', value('returning')]]),
                    ...(report.overlap == null ? [] : [['Вернулись из прошлого периода', number.format(report.overlap)]]),
                    ['Пик открытий, МСК', peak ? hour + ':00–' + hour + ':59' : '—']
                ]),
                breakdown('Устройства', report.devices, S.DEVICES),
                breakdown('Источники открытий', report.sources, S.SOURCES),
                breakdown('Где открыт сайт', report.contexts, S.CONTEXTS),
                breakdown('Открытия по типу профиля', report.identities, S.IDENTITIES),
                table('Самые посещаемые страницы', ['Страница', 'Открытия'], report.pages.map(p => [S.PAGES[p.key], value('views', p)])),
                ...(report.start !== report.end && m.views ? [activityMap(report)] : [])
            ];
        }
        if (tab === 'materials') {
            const topics = report.topics.map(item => {
                const name = el('span', 'rp-topic');
                const title = S.topicName(item, catalog, language.code);
                if (Object.hasOwn(catalog?.[item.scope] || {}, item.id) && /^[a-z0-9-]+$/.test(item.scope)) {
                    const link = el('a', '', title);
                    link.href = item.scope + '.html#' + encodeURIComponent(item.id);
                    name.append(link);
                } else name.append(el('span', '', title));
                name.append(el('small', '', S.PAGES[item.scope]));
                return [name, value('topicViews', item), value('engaged', item), duration(item.topicViews ? item.seconds / item.topicViews : null)];
            });
            return [
                table('Темы', ['Тема', 'Открытия', 'От 15 с', 'Среднее время'], topics, true),
                table('Страницы', ['Страница', 'Открытия', 'Время'], report.pages.map(item => [
                    S.PAGES[item.key], value('views', item), duration(item.seconds / item.views)
                ])),
                actions('Работа с конспектом', ['bookmarkAdd', 'bookmarkOpen', 'bookmarkRemove', 'filter', 'copy'])
            ];
        }
        if (tab === 'study') {
            const subjects = report.subjects.filter(s => s.studyStart + s.studyResume + s.studyFinish + s.studyAnswer > 0)
                .sort((a, b) => b.studyAnswer - a.studyAnswer);
            return [
                metricTable('Повторение по предметам', 'Предмет', subjects, S.PAGES, {
                    studyStart: 'Начали', studyResume: 'Продолжили', studyFinish: 'Завершили', studyAnswer: 'Оценки карточек'
                }, true),
                actions('Ход занятия', ['studyPause', 'studyResume', 'studyEmpty']),
                actions('Карточки', ['studyAnswer', 'studyUndo', 'studySource'])
            ];
        }
        if (tab === 'actions') {
            const group = byFormat => report.search.filter(r => ['formula', 'text'].includes(r.key) === byFormat);
            const searchColumns = { searches: 'Поиски', opened: 'Переходы', empty: 'Пусто', searchErrors: 'Ошибки' };
            return [
                metricTable('Где ищут', 'Область', group(false), S.SEARCH_TYPES, searchColumns, true),
                metricTable('Что ищут', 'Тип', group(true), S.SEARCH_TYPES, searchColumns, true),
                ...(report.home.length ? [metricTable('Переходы с главной', 'Куда', report.home, S.PAGES, S.HOME_AREAS, true)] : []),
                actions('Экспорт и офлайн', ['pdfDownload', 'pdfPreview', 'pdfPrint', 'pdfError', 'offlineSave', 'offlineError']),
                actions('Инструменты', ['bookmarkAdd', 'bookmarkRemove', 'bookmarkOpen', 'copy', 'filter'])
            ];
        }
        const performanceColumns = { measurements: 'Замеры', lcp: 'LCP', inp: 'INP', cls: 'CLS', navigationMs: 'Загрузка', failedResources: 'Ошибки' };
        return [
            list('Надёжность загрузки', [
                ['Всего замеров', value('measurements')], ['Загрузки с ошибками ресурсов', value('failedLoads')],
                ['Не загрузилось ресурсов', value('failedResources')]
            ]),
            actions('Ошибки на страницах', ['scriptError', 'promiseError', 'connectionLost', 'pdfError', 'offlineError']),
            metricTable('По устройствам · P75', 'Устройство', report.qualityDevices, S.DEVICES, performanceColumns, true),
            metricTable('По страницам · P75', 'Страница', report.qualityPages, S.PAGES, performanceColumns, true),
            ...(report.versions.length > 1 ? [metricTable('По версиям сайта · P75', 'Версия', report.versions,
                Object.fromEntries(report.versions.map(row => [row.key, row.key])), performanceColumns, true)] : [])
        ];
    }

    function drawChart(metric, title, { current, previous }, selectedIndex) {
        const node = panel(title, true);
        node.classList.add('rp-chart');
        const byHour = current.start === current.end && metric === 'views';
        const series = r => byHour ? r.hours : r.days.map(day => day[metric]);
        const values = series(current);
        const prior = previous ? series(previous) : [];
        const all = [...values, ...prior].filter(Number.isFinite);
        if (!all.length) return empty(node);
        const max = Math.max(...all);
        if (max === 0) return empty(node, 'За этот период все значения равны нулю');
        const label = (r, i) => dateLabel(r.start + (byHour ? 0 : i)) + (byHour ? ', ' + i + ':00' : '');
        const focus = el('div', 'rp-highlight');
        const chart = el('div', 'rp-plot');
        const plot = el('div', 'rp-bars');
        const axis = el('div', 'rp-axis');
        const marks = [max, max / 2, 0];
        marks.forEach((v, i) => axis.append(el('span', '', i === 1 && (max < 2 || !Number.isInteger(max / 2)) ? '' : display(metric, v))));
        chart.append(axis, plot);
        plot.tabIndex = 0;
        plot.setAttribute('role', 'slider');
        plot.setAttribute('aria-label', t(byHour ? '{metric} по часам' : '{metric} по дням', { metric: t(title) }));
        plot.setAttribute('aria-valuemin', '1');
        plot.setAttribute('aria-valuemax', String(values.length));
        const bars = [];
        function bar(value, kind) {
            const stick = el('span', 'rp-bar rp-' + kind);
            if (value === null) stick.classList.add('rp-gap');
            else if (value > 0) stick.style.height = 'max(2px, ' + (value / max * 100) + '%)';
            return stick;
        }
        for (let i = 0; i < values.length; i++) {
            const column = el('div', 'rp-column');
            column.setAttribute('aria-hidden', 'true');
            if (previous) column.append(bar(prior[i], 'prev'));
            column.append(bar(values[i], 'now'));
            const step = Math.ceil(values.length / 7);
            const tick = i % step === 0 && (i <= values.length - step || i === 0);
            if (values.length > 1 && (tick || i === values.length - 1)) {
                const x = byHour ? i : Number(S.isoDay(current.start + i).slice(-2));
                column.append(el('small', 'rp-tick', String(x)));
            }
            plot.append(column);
            bars.push(column);
        }
        let cursor = -1;
        function select(index) {
            const i = Math.max(0, Math.min(values.length - 1, index));
            if (i === cursor) return;
            bars[cursor]?.classList.remove('rp-cursor');
            bars[i].classList.add('rp-cursor');
            cursor = i;
            focus.replaceChildren();
            const point = (r, data, kind) => {
                const legend = el('div', 'rp-key rp-' + kind, label(r, i) + ' ');
                legend.append(el('strong', '', display(metric, data[i])));
                focus.append(legend);
                return legend.textContent;
            };
            const text = [point(current, values, 'now')];
            if (previous) text.push(point(previous, prior, 'prev'));
            plot.setAttribute('aria-valuenow', String(i + 1));
            plot.setAttribute('aria-valuetext', text.join(', '));
        }
        function pointAt(event) {
            const rect = plot.getBoundingClientRect();
            if (rect.width) select(Math.floor((event.clientX - rect.left) / rect.width * values.length));
        }
        plot.addEventListener('pointermove', pointAt);
        plot.addEventListener('pointerdown', pointAt);
        plot.addEventListener('keydown', e => {
            const keys = { ArrowRight: cursor + 1, ArrowUp: cursor + 1, ArrowDown: cursor - 1, ArrowLeft: cursor - 1, Home: 0, End: values.length - 1 };
            if (Object.hasOwn(keys, e.key)) { e.preventDefault(); select(keys[e.key]); }
        });
        let last = values.length - 1;
        if (byHour) while (last > 0 && values[last] == null) last--;
        select(selectedIndex ?? last);
        node.append(focus, chart);
        return node;
    }

    function compareNote(key, { current, previous }) {
        const now = current.metrics[key];
        if (!previous || now == null) return null;
        const before = previous.metrics[key];
        if (before == null || (S.COUNTER_KEYS.has(key) &&
            (current.coverage < current.days.length || previous.coverage < previous.days.length))) {
            return el('span', 'rp-delta', 'Нет сравнения');
        }
        const difference = now - before;
        const sign = difference > 0 ? '+' : '−';
        const percentage = Math.abs(difference / (before || 1) * 100);
        const change = !difference ? 'Без изменений' : !before ? 'Было 0'
            : percentage < 0.1 ? 'Менее 0,1%' : sign + number.format(Math.round(percentage * 10) / 10) + '%';
        const badge = el('span', 'rp-delta', change);
        if (difference && before && S.VITAL_KEYS.has(key)) badge.classList.add(difference > 0 ? 'rp-slower' : 'rp-faster');
        badge.title = t('Предыдущий период — {value}', { value: display(key, before) });
        return badge;
    }

    // One bounded key-range read per tree, independent of the number of days.
    // Avoid a read of the entire project or a permanently subscribed timeline.
    async function read(database, source, start, end) {
        const key = day => source === 'usageCounters' ? 'd' + day : S.isoDay(day);
        const query = database.ref(source).orderByKey().startAt(key(start)).endAt(key(end));
        let timer;
        try {
            const snapshot = await Promise.race([
                query.once('value'),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error('Report timeout')), 12000);
                })
            ]);
            return snapshot.val() || {};
        } finally {
            clearTimeout(timer);
        }
    }

    function create({ database, allowed, now, notify }) {
        const root = byId('reportWorkspace');
        const refresh = byId('refreshUsageBtn');
        const download = byId('reportsCsv');
        const results = byId('reportResults');
        const cards = byId('reportCards');
        const status = byId('reportStatus');
        const chart = byId('reportChart');
        const details = byId('reportPanels');
        const compare = byId('reportCompare');
        const custom = byId('reportCustomDates');
        const from = byId('reportFrom');
        const to = byId('reportTo');
        const hint = byId('reportRangeHint');
        const customButton = root.querySelector('[data-days="0"]');
        const today = () => S.dayNo(now());
        let tab = 'audience';
        let metric = 'views';
        let preset = 7;
        let range = null;
        let reports = null;
        let catalog = null;
        let unavailable = [];
        let lastSuccess = null;
        let stale = false;
        let generation = 0;
        let busy = false;
        let statusLabel = '';
        let hintLabel = 'До 31 дня';
        const applyLabels = bindLabels();
        applyLabels();
        hint.textContent = t(hintLabel);

        function setHint(text) {
            hintLabel = text;
            hint.textContent = t(text);
        }
        function setStatus(text) {
            statusLabel = text;
            status.textContent = t(text);
        }
        byId('view-analytics').querySelector('.report-language').addEventListener('click', event => {
            const button = event.target.closest('[data-report-language]');
            if (!button || !allowed() || !language.select(button.dataset.reportLanguage)) return;
            updateFormatters();
            applyLabels();
            updateControls();
            hint.textContent = t(hintLabel);
            const plot = chart.querySelector('[aria-valuenow]');
            const index = plot ? Number(plot.getAttribute('aria-valuenow')) - 1 : undefined;
            const expanded = [...details.querySelectorAll('.rp-more')].map(btn => btn.getAttribute('aria-expanded') === 'true');
            if (reports) {
                render(index);
                [...details.querySelectorAll('.rp-more')].forEach((btn, i) => { if (expanded[i]) btn.click(); });
            }
            if (!reports || busy) status.textContent = t(statusLabel);
            window.dispatchEvent(new CustomEvent('almanion:stats-language'));
        });

        function updateControls() {
            for (const btn of root.querySelectorAll('[data-days]')) {
                btn.setAttribute('aria-pressed', String(Number(btn.dataset.days) === preset));
            }
            for (const btn of root.querySelectorAll('[data-report]')) {
                btn.setAttribute('aria-pressed', String(btn.dataset.report === tab));
            }
            if (!range) return;
            byId('reportIdentity').hidden = tab !== 'audience';
            const showYear = S.isoDay(range.first).slice(0, 4) !== S.isoDay(today()).slice(0, 4);
            const format = (start, end) => showYear ? S.isoDay(start) + ' – ' + S.isoDay(end) : dateRange(start, end);
            const current = el('span', 'rp-key rp-now', format(range.start, range.end));
            const dates = byId('reportDates');
            dates.replaceChildren(current);
            if (range.compare) dates.append(el('span', 'rp-key rp-prev', format(range.first, range.start - 1)));
            const stamp = lastSuccess && range.end === today()
                ? t('На {time} МСК', { time: time.format(lastSuccess) }) : t('МСК');
            dates.append(el('span', 'rp-zone', range.end === today() ? t('{stamp} · день не завершён', { stamp }) : stamp));
        }

        function selectMetric(key, selectedIndex) {
            if (!reports) return;
            metric = key;
            for (const btn of cards.children) btn.setAttribute('aria-pressed', String(btn.dataset.metric === metric));
            const title = tabs[tab].cards.find(([id]) => id === key)[1];
            chart.replaceChildren(drawChart(key, title, reports, selectedIndex));
        }

        function render(selectedIndex) {
            if (!reports || !allowed()) return;
            const current = reports.current;
            const meta = tabs[tab];
            const warnings = [];
            if (stale) warnings.push(t('Не удалось обновить отчёт. Показаны данные на {time} МСК.', { time: time.format(lastSuccess) }));
            if (unavailable.length) warnings.push(t('Не удалось загрузить {sources}. Попробуйте обновить.', {
                sources: unavailable.map(label => t(label)).join(', ')
            }));
            if (tab !== 'audience' && current.coverage < current.days.length && !unavailable.includes('действия')) {
                const coverage = current.coverage
                    ? t('Счётчики действий работали {days} из {total} дн.', { days: current.coverage, total: current.days.length })
                    : t('За этот период ещё нет замеров действий.');
                warnings.push(coverage + ' ' + t('Пропуски отмечены прочерком.'));
            }
            if (!current.metrics.views && !current.metrics.samples && !current.metrics.measurements && !unavailable.length && !stale) {
                warnings.splice(0, warnings.length, t('За этот период нет данных. Попробуйте выбрать другие даты.'));
            }
            status.textContent = warnings.join(' ');
            status.classList.toggle('is-error', stale || unavailable.length > 0);
            const buttons = meta.cards.map(([key, title]) => {
                const btn = el('button', 'rp-card');
                btn.type = 'button';
                btn.dataset.metric = key;
                btn.setAttribute('aria-controls', 'reportChart');
                btn.append(el('span', 'rp-label', title), el('strong', 'rp-value', display(key, current.metrics[key])));
                const changes = el('span', 'rp-meta');
                const delta = compareNote(key, reports);
                if (delta) changes.append(delta);
                if (tab === 'quality') {
                    const count = current.metrics[key + 'Count'];
                    if (count) changes.append(el('small', '', 'n = ' + number.format(count)));
                }
                if (changes.childElementCount) btn.append(changes);
                return btn;
            });
            cards.replaceChildren(...buttons);
            selectMetric(metric, selectedIndex);
            details.replaceChildren(...panels(tab, current, catalog));
            const help = meta.help.concat('Сутки считаются по Москве. При сравнении берётся предыдущий отрезок той же длины. Отдельные события могут не попасть в отчёт, если вкладка закрыта до отправки или сеть недоступна.');
            byId('reportExplanation').replaceChildren(...help.map(line => el('p', '', line)));
            results.hidden = false;
        }

        function setLoading(flag) {
            busy = flag;
            refresh.disabled = flag;
            refresh.setAttribute('aria-busy', String(flag));
            results.setAttribute('aria-busy', String(flag));
            download.disabled = flag || !reports || unavailable.length >= 3;
        }
        async function topicCatalog() {
            if (catalog) return catalog;
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 5000);
            try {
                const response = await fetch('admin-topics.json', { signal: controller.signal });
                if (!response.ok) return null;
                return await response.json();
            } catch (_) {
                return null;
            } finally { clearTimeout(timer); }
        }
        async function load(manual = false) {
            if (!allowed()) return;
            const id = ++generation;
            const end = preset ? today() : range.end;
            const canKeep = manual && reports && lastSuccess && range.end === end && range.compare === compare.checked;
            range = S.period(preset ? end - preset + 1 : range.start, end, compare.checked);
            if (!canKeep) {
                reports = null;
                lastSuccess = null;
                results.hidden = true;
            }
            updateControls();
            setLoading(true);
            status.classList.remove('is-error');
            setStatus(manual ? 'Обновление…' : 'Загружаем статистику…');
            try {
                const sources = Object.keys(sourceTitles);
                const [snapshots, titles] = await Promise.all([
                    Promise.allSettled(sources.map(key => read(database, key, range.first, range.end))),
                    topicCatalog()
                ]);
                if (id !== generation || !allowed()) return;
                stale = Boolean(canKeep && snapshots.every(result => result.status === 'rejected'));
                if (stale) {
                    render();
                    return;
                }
                catalog = titles;
                const raw = {};
                unavailable = [];
                snapshots.forEach((result, index) => {
                    const key = sources[index];
                    if (result.status === 'fulfilled') raw[key] = result.value;
                    else unavailable.push(sourceTitles[key]);
                });
                lastSuccess = unavailable.length < sources.length ? now() : null;
                reports = S.comparePeriods(raw, range, lastSuccess);
                updateControls();
                render();
                if (manual && !unavailable.length) notify(t('Аналитика обновлена'));
            } catch (_) {
                if (id !== generation || !allowed()) return;
                reports = null;
                results.hidden = true;
                status.classList.add('is-error');
                setStatus('Не удалось построить отчёт. Попробуйте обновить данные.');
            } finally {
                if (id === generation) setLoading(false);
            }
        }
        function openDates(open) {
            custom.hidden = !open;
            customButton.setAttribute('aria-expanded', String(open));
            if (open && range) {
                from.max = to.max = S.isoDay(today());
                from.value = S.isoDay(range.start);
                to.value = S.isoDay(range.end);
                setHint('До 31 дня');
                from.focus();
            }
        }
        root.querySelector('.report-period').addEventListener('click', event => {
            const btn = event.target.closest('[data-days]');
            if (!btn || !allowed()) return;
            const value = Number(btn.dataset.days);
            if (!value) return openDates(custom.hidden);
            openDates(false);
            if (value === preset) return;
            preset = value;
            load();
        });
        custom.addEventListener('submit', event => {
            event.preventDefault();
            if (!allowed()) return;
            const start = S.parseDay(from.value);
            const end = S.parseDay(to.value);
            if (start == null || end == null || start > end || end > today() || start < 0) {
                setHint('Проверьте даты');
                return;
            }
            if (end - start >= S.MAX_DAYS) {
                setHint('Выберите не более 31 дня');
                return;
            }
            range = S.period(start, end, compare.checked);
            preset = 0;
            openDates(false);
            customButton.focus();
            load();
        });
        compare.addEventListener('change', () => load());
        byId('reportTabs').addEventListener('click', event => {
            const btn = event.target.closest('[data-report]');
            if (!btn || !allowed() || btn.dataset.report === tab) return;
            tab = btn.dataset.report;
            metric = tabs[tab].cards[0][0];
            updateControls();
            render();
        });
        cards.addEventListener('click', event => {
            const btn = event.target.closest('[data-metric]');
            if (btn && allowed()) selectMetric(btn.dataset.metric);
        });
        download.addEventListener('click', () => {
            if (!allowed() || !reports || busy) return;
            const file = new Blob([S.exportCsv(reports, catalog, language.code)], { type: 'text/csv;charset=utf-8' });
            const link = el('a');
            link.href = URL.createObjectURL(file);
            link.download = (language.code === 'en' ? 'Almanion-en-' : 'Almanion-') + S.isoDay(range.start) + '-' + S.isoDay(range.end) + '.csv';
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        });

        function reset() {
            generation++;
            root.hidden = true;
            download.hidden = true;
            tab = 'audience';
            metric = 'views';
            range = reports = catalog = null;
            lastSuccess = null;
            stale = false;
            unavailable = [];
            preset = 7;
            setHint('До 31 дня');
            setStatus('');
            compare.checked = true;
            from.value = to.value = '';
            openDates(false);
            root.querySelector('details').open = false;
            for (const node of [cards, chart, details, status, byId('reportDates'), byId('reportExplanation')]) {
                node.replaceChildren();
            }
            setLoading(false);
            updateControls();
        }
        return {
            reset,
            enable() {
                if (!allowed()) return;
                root.hidden = false;
                download.hidden = false;
            },
            show() {
                if (allowed() && !busy && (!range || (preset && range.end !== today()))) load();
            },
            refresh() { if (allowed() && !busy) load(true); }
        };
    }

    window.AdminReports = Object.freeze({ create, duration, read });
})();
