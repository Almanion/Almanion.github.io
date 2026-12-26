/* Pure, aggregate-only data model for the Almanion statistics dashboard. */
(function (root, factory) {
    'use strict';
    if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./admin-statistics-i18n.js'));
    else root.AdminStatistics = factory(root.AdminStatsLanguage);
})(typeof window !== 'undefined' ? window : globalThis, function (languages) {
    'use strict';

    const DAY = 86400000;
    const MSK = 3 * 3600000;
    const VISIT_GAP = 30 * 60000;
    const MAX_DAYS = 31;
    const PAGES = {
        index: 'Главная', physics: 'Физика · 9 класс', 'physics-8': 'Физика · 8 класс',
        'physics-10': 'Физика · 10 класс', 'physics-exam': 'Билеты по физике',
        'physics-zachet': 'Зачёт по физике', chemistry: 'Химия · 9 класс',
        'chemistry-10': 'Химия · 10 класс', geometry: 'Геометрия', 'geometry-formulas': 'Формулы по геометрии',
        'literature-10': 'Литература · 10 класс', 'russian-ege': 'Русский язык ЕГЭ',
        math: 'Алгебра', english: 'Английский язык', matcenter: 'МатЦентр', likbez: 'Ликбезы',
        'duty-10-1': 'Дежурство', 'tour-10-1': 'Поездка класса', planner: 'Планировщик',
        homework: 'Домашние задания', sport: 'Спорт', games: 'Игры', forecast: 'Прогнозы',
        profile: 'Профиль', contests: 'Контесты', other: 'Другие страницы'
    };
    const DEVICES = { mobile: 'Телефоны', tablet: 'Планшеты', desktop: 'Компьютеры', other: 'Неизвестно' };
    const SOURCES = {
        direct: 'Без источника', internal: 'Внутри сайта', google: 'Google', yandex: 'Яндекс',
        telegram: 'Telegram', vk: 'ВКонтакте', other: 'Другие сайты'
    };
    const CONTEXTS = { web: 'Браузер', telegram: 'Telegram', other: 'Неизвестно' };
    const IDENTITIES = { account: 'Аккаунты', anonymous: 'Анонимные профили', legacy: 'Старые данные' };
    const ACTIONS = {
        studyStart: 'Начали занятия', studyFinish: 'Завершили занятия', studyResume: 'Возобновили',
        studyPause: 'Поставили на паузу', studyAnswer: 'Оценили карточку', studyUndo: 'Отменили оценку',
        studySource: 'Открыли источник', studyEmpty: 'Нет доступных карточек',
        bookmarkAdd: 'Добавили в закладки', bookmarkRemove: 'Сняли закладку', bookmarkOpen: 'Перешли из закладок',
        filter: 'Изменили фильтр блоков', copy: 'Скопировали блок', pdfDownload: 'Скачивание PDF',
        pdfPreview: 'Предпросмотр PDF', pdfPrint: 'Открыли печать', pdfError: 'Ошибка PDF',
        offlineSave: 'Сохранили без сети', offlineError: 'Ошибка сохранения без сети',
        scriptError: 'Ошибки скриптов', promiseError: 'Необработанные ошибки', connectionLost: 'Потери сети'
    };
    const SEARCH_TYPES = { page: 'По предмету', section: 'По разделу', all: 'По сайту', text: 'Текст', formula: 'Формулы' };
    const HOME_AREAS = { quick: 'Быстрый доступ', subjects: 'Предметы', extra: 'Дополнительно', total: 'Всего' };
    const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const VITALS = { lcp: 'LCP, мс', inp: 'INP, мс', cls: 'CLS', navigationMs: 'Загрузка, мс' };
    const METRICS = {
        views: 'Открытия страниц', visits: 'Визиты', accounts: 'Активные аккаунты', browsers: 'Анонимные профили',
        returning: 'Аккаунты в разные дни', pagesPerVisit: 'Страниц за визит', duration: 'Время на странице, с',
        topicViews: 'Открытия тем', engaged: 'Открытия от 15 с', seconds: 'Время в темах, с', topicDuration: 'На открытие темы, с',
        searches: 'Поиски', opened: 'Переходы из поиска', empty: 'Без результатов', searchErrors: 'Ошибки поиска',
        formulas: 'Поиски формул', samples: 'Открытия с учётом действий',
        measurements: 'Замеры загрузки', failedResources: 'Ошибки ресурсов', failedLoads: 'Загрузки с ошибками ресурсов',
        ...ACTIONS, ...VITALS
    };
    const COUNTER_KEYS = new Set([
        'topicViews', 'engaged', 'seconds', 'topicDuration', 'searches', 'opened', 'empty',
        'searchErrors', 'formulas', 'samples', ...Object.keys(ACTIONS)
    ]);
    const VITAL_KEYS = new Set(['measurements', 'failedResources', 'failedLoads', ...Object.keys(VITALS)]);
    const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    const entries = obj => obj && typeof obj === 'object' ? Object.entries(obj) : [];
    const amount = input => Number.isSafeInteger(input) && input > 0 && input <= 100000000 ? input : 0;
    const add = (obj, key, count = 1) => { obj[key] = (obj[key] || 0) + count; };
    const ratio = (value, total) => total > 0 ? value / total : null;
    const dayNo = timestamp => Math.floor((timestamp + MSK) / DAY);
    const isoDay = number => new Date(number * DAY).toISOString().slice(0, 10);

    function parseDay(key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
        const day = Date.parse(key + 'T00:00:00Z') / DAY;
        return Number.isInteger(day) && isoDay(day) === key ? day : null;
    }

    function period(start, end, compare = true) {
        const length = end - start + 1;
        if (![start, end].every(Number.isInteger) || start < 0 || length < 1 || length > MAX_DAYS) {
            throw new RangeError(languages.t('Выберите от 1 до 31 дня'));
        }
        return { start, end, length, compare, first: compare ? start - length : start };
    }

    function pageKey(raw) {
        const slug = String(raw || '/').split(/[?#]/)[0].replace(/^\/+|\.html$/gi, '') || 'index';
        return own(PAGES, slug) ? slug : 'other';
    }

    function sourceKey(raw) {
        if (own(SOURCES, raw)) return raw;
        const host = String(raw || '').toLowerCase();
        if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
        if (/(^|\.)(yandex|ya)\.[a-z.]+$/.test(host)) return 'yandex';
        if (/(^|\.)(t\.me|telegram\.org)$/.test(host)) return 'telegram';
        if (/(^|\.)vk\.(ru|com)$/.test(host)) return 'vk';
        return host ? 'other' : 'direct';
    }

    function bucket(map, key, make) {
        if (!map.has(key)) map.set(key, make());
        return map.get(key);
    }
    function eachSample(records, callback) {
        for (const [uid, values] of entries(records)) {
            for (const [id, record] of entries(values)) {
                if (record && typeof record === 'object' && !Array.isArray(record)) callback(record, uid, id);
            }
        }
    }

    function distribution() {
        return { measurements: 0, failedResources: 0, failedLoads: 0, lcp: [], cls: [], inp: [], navigationMs: [] };
    }
    function observe(group, sample) {
        group.measurements++;
        const failures = amount(sample.failedResources);
        group.failedResources += failures;
        if (failures) group.failedLoads++;
        for (const name of Object.keys(VITALS)) {
            const value = sample[name];
            if (name === 'cls' && sample.clsSupported === false) continue;
            // Timing zero means no measurement. A layout shift of zero is valid.
            if (Number.isFinite(value) && value >= 0 && value <= (name === 'cls' ? 100 : 120000)
                && (value > 0 || name === 'cls')) group[name].push(value);
        }
    }
    function p75(group) {
        const result = { measurements: group.measurements, failedResources: group.failedResources, failedLoads: group.failedLoads };
        for (const name of Object.keys(VITALS)) {
            const values = group[name].sort((a, b) => a - b);
            result[name] = values.length ? values[Math.ceil(values.length * 0.75) - 1] : null;
            result[name + 'Count'] = values.length;
        }
        return result;
    }

    function emptyMetrics() {
        return Object.fromEntries(Object.keys(METRICS).map(k => [k, 0]));
    }

    function aggregateCounters(raw, daily, subjects, topics, search, home) {
        for (const [scope, values] of entries(raw)) {
            if (!own(PAGES, scope)) continue;
            const subject = bucket(subjects, scope, () => ({ key: scope, ...emptyMetrics() }));
            function addToBoth(key, count) {
                add(daily, key, count);
                add(subject, key, count);
            }
            for (const [name, value] of entries(values)) {
                const count = amount(value);
                if (!count) continue;
                if (name === 'samples' || own(ACTIONS, name)) {
                    addToBoth(name, count);
                    continue;
                }
                const link = /^home_(quick|subjects|extra)_([a-z0-9-]+)$/.exec(name);
                if (scope === 'index' && link && own(PAGES, link[2])) {
                    const row = bucket(home, link[2], () => ({ key: link[2], quick: 0, subjects: 0, extra: 0, total: 0 }));
                    add(row, link[1], count);
                    add(row, 'total', count);
                    continue;
                }
                const topic = /^(view|engaged|seconds)_([a-zA-Z0-9][a-zA-Z0-9_-]{0,89})$/.exec(name);
                if (topic) {
                    const id = topic[2];
                    const key = topic[1] === 'view' ? 'topicViews' : topic[1];
                    const row = bucket(topics, scope + '/' + id, () => ({ scope, id, topicViews: 0, engaged: 0, seconds: 0 }));
                    add(row, key, count);
                    addToBoth(key, count);
                    continue;
                }
                const query = /^search_(page|section|all)_(formula|text)_(hit|empty|error|open)$/.exec(name);
                if (!query) continue;
                const [, area, format, outcome] = query;
                const rows = [area, format].map(key => bucket(search, key, () => ({
                    key, searches: 0, opened: 0, empty: 0, searchErrors: 0
                })));
                const fields = outcome === 'open' ? ['opened'] : ['searches'];
                if (outcome === 'empty') fields.push('empty');
                if (outcome === 'error') fields.push('searchErrors');
                if (outcome !== 'open' && format === 'formula') addToBoth('formulas', count);
                for (const key of fields) {
                    addToBoth(key, count);
                    rows.forEach(row => add(row, key, count));
                }
            }
        }
    }

    // Only the aggregated result is passed to the renderer or CSV exporter.
    // The Firebase path, not a client-provided visitorId, is the identity.
    function summarize(raw, start, end, compareAccounts) {
        const metrics = emptyMetrics();
        const devices = {}, sources = {}, contexts = {}, identities = {};
        const days = [], hours = Array(24).fill(0);
        const week = WEEK.map(() => Array(8).fill(0));
        const home = new Map(), versions = new Map();
        const accounts = new Map(), browsers = new Set(), lastSeen = new Map();
        const pages = new Map(), topics = new Map(), subjects = new Map(), search = new Map();
        const quality = distribution(), qualityPages = new Map(), qualityDevices = new Map();
        let coverage = 0;
        for (let n = start; n <= end; n++) {
            const key = isoDay(n);
            const day = { ...emptyMetrics(), key };
            const todayAccounts = new Set(), todayBrowsers = new Set(), deviceOf = new Map();
            const openings = [];
            eachSample(raw.analyticsSessions?.[key], (row, uid, id) => {
                if (typeof row.page !== 'string') return;
                const page = pageKey(row.page);
                const device = own(DEVICES, row.device) ? row.device : 'other';
                const kind = !row.authProvider ? 'legacy' : row.authProvider === 'anonymous' ? 'anonymous' : 'account';
                const seconds = Math.min(86400, amount(row.durationSeconds));
                const started = Number.isFinite(row.startedAt) && row.startedAt > 0 ? row.startedAt : 0;
                add(devices, device);
                add(identities, kind);
                add(contexts, own(CONTEXTS, row.browserContext) ? row.browserContext : 'other');
                add(sources, sourceKey(row.referrerHost));
                deviceOf.set(uid + '/' + id, device);
                if (kind === 'account') todayAccounts.add(uid);
                if (kind === 'anonymous') todayBrowsers.add(uid);
                if (started) {
                    const stamp = new Date(started + MSK);
                    const hour = stamp.getUTCHours();
                    hours[hour]++;
                    week[(stamp.getUTCDay() + 6) % 7][Math.floor(hour / 3)]++;
                }
                const item = bucket(pages, page, () => ({ key: page, views: 0, seconds: 0 }));
                item.views++;
                item.seconds += seconds;
                day.views++;
                day.duration += seconds;
                openings.push({ who: kind + '/' + uid, started, end: started + seconds * 1000 });
            });
            // A navigation is a page opening. A visit ends after 30 minutes
            // without a visible page. Simultaneous tabs don't start new visits.
            for (const row of openings.sort((a, b) => a.started - b.started)) {
                const previous = lastSeen.get(row.who);
                if (!row.started || previous == null || row.started - previous >= VISIT_GAP) day.visits++;
                if (row.started) lastSeen.set(row.who, Math.max(previous || 0, row.end));
            }
            day.accounts = todayAccounts.size;
            day.browsers = todayBrowsers.size;
            for (const uid of todayAccounts) {
                if (accounts.has(uid)) day.returning++;
                accounts.set(uid, (accounts.get(uid) || 0) + 1);
            }
            todayBrowsers.forEach(uid => browsers.add(uid));

            const dailyQuality = distribution();
            eachSample(raw.webVitals?.[key], (sample, uid, id) => {
                if (typeof sample.page !== 'string') return;
                const device = deviceOf.get(uid + '/' + id) || 'other';
                observe(dailyQuality, sample);
                observe(quality, sample);
                observe(bucket(qualityPages, pageKey(sample.page), distribution), sample);
                observe(bucket(qualityDevices, device, distribution), sample);
                const revision = String(sample.deployment || '');
                if (/^[0-9a-f]{7,40}$/.test(revision)) {
                    observe(bucket(versions, revision.slice(0, 8), distribution), sample);
                }
            });
            aggregateCounters(raw.usageCounters?.['d' + n], day, subjects, topics, search, home);
            if (day.samples) coverage++;
            for (const field of Object.keys(metrics)) metrics[field] += day[field];
            day.duration = ratio(day.duration, day.views);
            day.pagesPerVisit = ratio(day.views, day.visits);
            day.topicDuration = ratio(day.seconds, day.topicViews);
            Object.assign(day, p75(dailyQuality));
            days.push(day);
        }
        metrics.accounts = accounts.size;
        metrics.browsers = browsers.size;
        metrics.returning = [...accounts.values()].filter(count => count > 1).length;
        if (compareAccounts) compareAccounts(accounts);
        metrics.duration = ratio(metrics.duration, metrics.views);
        metrics.topicDuration = ratio(metrics.seconds, metrics.topicViews);
        metrics.pagesPerVisit = ratio(metrics.views, metrics.visits);
        Object.assign(metrics, p75(quality));

        for (const row of [...days, metrics]) {
            if (!row.samples || !raw.usageCounters) COUNTER_KEYS.forEach(key => { row[key] = null; });
            if (!row.measurements || !raw.webVitals) VITAL_KEYS.forEach(key => { row[key] = null; });
            if (!raw.analyticsSessions) {
                for (const key of ['views', 'visits', 'accounts', 'browsers', 'returning', 'duration', 'pagesPerVisit']) row[key] = null;
            }
        }
        const by = key => (a, b) => b[key] - a[key];
        const perGroup = map => [...map].map(([key, group]) => ({ key, ...p75(group) })).sort(by('measurements'));
        return {
            start, end, days, metrics, coverage, hours, week, devices, sources, contexts, identities,
            home: [...home.values()].sort(by('total')), versions: perGroup(versions),
            pages: [...pages.values()].sort(by('views')), subjects: [...subjects.values()].sort(by('topicViews')),
            topics: [...topics.values()].sort(by('topicViews')), search: [...search.values()].sort(by('searches')),
            qualityPages: perGroup(qualityPages), qualityDevices: perGroup(qualityDevices)
        };
    }

    function comparePeriods(raw, range, asOf) {
        let priorAccounts, overlap = 0;
        const previous = range.compare
            ? summarize(raw, range.first, range.start - 1, users => { priorAccounts = users; }) : null;
        const current = summarize(raw, range.start, range.end, users => {
            if (priorAccounts) for (const id of users.keys()) if (priorAccounts.has(id)) overlap++;
        });
        if (previous?.metrics.accounts) current.overlap = overlap;
        // A missing source and hours that have not occurred are neither
        // measured zeros nor a drop in activity. The same gaps apply to CSV.
        for (const result of [current, previous]) {
            if (result && result.metrics.views == null) result.hours.fill(null);
        }
        if (range.length === 1 && dayNo(asOf) === range.end) {
            const hour = new Date(asOf + MSK).getUTCHours();
            current.hours.fill(null, hour + 1);
        }
        return { current, previous };
    }

    function topicName(row, catalog, language = 'ru') {
        const subject = catalog?.[row.scope];
        return subject && own(subject, row.id) && typeof subject[row.id] === 'string'
            ? languages.topic(subject[row.id], language) : languages.translate('Тема без названия', language);
    }

    function csvCell(value, language) {
        if (value == null) return '';
        if (typeof value === 'number') return Number.isFinite(value) ? String(+value.toFixed(4)).replace('.', language === 'en' ? '.' : ',') : '';
        const plain = String(value).replace(/[\r\n\t]+/g, ' ');
        // A public title may begin with an Excel formula or whitespace.
        return '"' + (/^[\s\uFEFF]*[=+\-@]/.test(plain) ? "'" : '') + plain.replace(/"/g, '""') + '"';
    }

    function exportCsv(reports, catalog, language = 'ru') {
        const t = label => languages.translate(label, language);
        const separator = language === 'en' ? ',' : ';';
        const rows = [['Период с', 'Период по', 'Группа', 'Раздел', 'Показатель', 'Значение'].map(t)];
        for (const r of [reports.current, reports.previous]) {
            if (!r) continue;
            const from = isoDay(r.start), to = isoDay(r.end);
            function row(group, section, label, value) {
                if (value != null) rows.push([from, to, t(group), t(section), t(label), value]);
            }
            const values = (group, section, item, keys) => keys.forEach(key => row(group, section, METRICS[key], item[key]));
            function quality(group, section, item) {
                for (const key of Object.keys(VITALS)) {
                    if (item[key] != null) row(group, section, t('Замеров · ') + t(VITALS[key]), item[key + 'Count']);
                }
            }
            values('Сводка', 'Весь период', r.metrics, Object.keys(METRICS));
            quality('Сводка', 'Весь период', r.metrics);
            for (const day of r.days) {
                values('По дням', day.key, day, Object.keys(METRICS));
                quality('По дням', day.key, day);
            }
            for (const [title, groups, labels] of [
                ['Устройства', r.devices, DEVICES], ['Источники', r.sources, SOURCES],
                ['Браузеры', r.contexts, CONTEXTS], ['Профили', r.identities, IDENTITIES]
            ]) {
                for (const [key, count] of entries(groups)) row(title, labels[key], METRICS.views, count);
            }
            if (r.metrics.views) r.hours.forEach((value, hour) => row('Часы, МСК', hour + ':00', METRICS.views, value));
            if (r.metrics.views) r.week.forEach((bins, i) => bins.forEach((value, block) =>
                row('Начало трёхчасового интервала, МСК', t(WEEK[i]) + ' ' + block * 3 + ':00', METRICS.views, value)));
            if (r.overlap != null) row('Аудитория', 'Сравнение', 'Аккаунты в обоих периодах', r.overlap);
            for (const item of r.home) {
                for (const [area, title] of entries(HOME_AREAS)) row('С главной', PAGES[item.key], title, item[area]);
            }
            for (const item of r.pages) {
                row('Страницы', PAGES[item.key], METRICS.views, item.views);
                row('Страницы', PAGES[item.key], METRICS.duration, ratio(item.seconds, item.views));
            }
            for (const item of r.subjects) {
                values('Материалы', PAGES[item.key], item, [...COUNTER_KEYS].filter(key => key !== 'topicDuration'));
            }
            for (const item of r.topics) {
                values(PAGES[item.scope], topicName(item, catalog, language), item, ['topicViews', 'engaged', 'seconds']);
            }
            for (const item of r.search) {
                values('Поиск', SEARCH_TYPES[item.key], item, ['searches', 'opened', 'empty', 'searchErrors']);
            }
            for (const [group, items, names] of [
                ['Качество по страницам', r.qualityPages, PAGES],
                ['Качество по устройствам', r.qualityDevices, DEVICES]
            ]) {
                for (const item of items) {
                    values(group, names[item.key], item, [...VITAL_KEYS]);
                    quality(group, names[item.key], item);
                }
            }
            for (const version of r.versions) {
                values('Версии сайта', version.key, version, [...VITAL_KEYS]);
                quality('Версии сайта', version.key, version);
            }
        }
        return '\uFEFF' + rows.map(row => row.map(value => csvCell(value, language)).join(separator)).join('\r\n') + '\r\n';
    }

    return Object.freeze({
        PAGES, DEVICES, SOURCES, CONTEXTS, IDENTITIES, ACTIONS, SEARCH_TYPES, VITALS, METRICS, WEEK, HOME_AREAS,
        COUNTER_KEYS, VITAL_KEYS, MAX_DAYS, dayNo, isoDay, parseDay, period, summarize, comparePeriods, topicName, exportCsv
    });
});
