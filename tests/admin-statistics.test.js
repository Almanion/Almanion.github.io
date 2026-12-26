'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../admin-statistics.js');

const midnight = Date.parse('2026-12-25T21:00:00Z');
const day = S.dayNo(midnight);
assert.equal(S.isoDay(day - 1), '2026-12-25');
assert.equal(S.isoDay(day), '2026-12-26');
assert.equal(S.dayNo(midnight - 1), day - 1);
assert.equal(S.parseDay('2026-02-29'), null);
assert.equal(S.parseDay('2024-02-29'), S.dayNo(Date.parse('2024-02-29T00:00:00Z')));
assert.deepEqual(S.period(day - 6, day), { start: day - 6, end: day, length: 7, first: day - 13, compare: true });
assert.throws(() => S.period(day - 31, day));
assert.throws(() => S.period(day + 1, day));

const page = (minute, seconds, name = '/', provider = 'password') => ({
    page: name, visitorId: 'untrusted-field', pageTitle: 'Not public', device: 'mobile', browserContext: 'web',
    startedAt: midnight + minute * 60000, authProvider: provider, durationSeconds: seconds,
    referrerHost: 'private.school.example'
});
const vitals = (lcp, inp, cls, failedResources = 0) => ({ page: '/', lcp, inp, cls, navigationMs: 200, failedResources });
const raw = {
    analyticsSessions: {
        [S.isoDay(day - 2)]: { userA: { one: page(-1500, 5) } },
        [S.isoDay(day - 1)]: { userA: { a: page(-3, 60) } },
        [S.isoDay(day)]: {
            userA: {
                c: page(34, 20, '/physics-10.html#private-fragment'),
                b: page(1, 180, '/index.html?private-query'),
                a: page(0, 0)
            },
            userB: { d: page(3, 10, '/math.html') },
            guest: { e: page(70, 30, '/private/person', 'anonymous') },
            old: { f: page(101, 0, '/__proto__', null) },
            broken: { none: null, wrong: 'value' }
        }
    },
    webVitals: {
        [S.isoDay(day)]: {
            userA: { a: vitals(1200, 0, 0), b: vitals(800, 220, 0.1, 3), c: vitals(0, 60, 0) },
            userB: { d: vitals(1700, 400, 0.03) },
            guest: { e: vitals(2000, 72, 0.02) }
        }
    },
    usageCounters: {
        ['d' + day]: {
            'physics-10': {
                samples: 1, view_gas: 3, engaged_gas: 1, seconds_gas: 61,
                studyStart: 2, studyFinish: 1, studyAnswer: 14, studyUndo: 1,
                search_section_text_hit: 4, search_section_text_open: 3, search_all_formula_empty: 2, search_all_formula_error: 1,
                query: 'secret-query', name: 'user-name', bookmarkOpen: -1
            },
            math: { samples: 1, view_gas: 1, seconds_gas: 19, search_page_formula_hit: 1, search_page_formula_open: 1, studyStart: 1 },
            index: { samples: 2, home_quick_math: 5, home_subjects_math: 2, home_extra_private: 29 }
        }
    }
};
const result = S.comparePeriods(raw, S.period(day - 1, day));
const { current: r, previous } = result;
assert.equal(previous.metrics.views, 1);
assert.equal(previous.metrics.searches, null);
assert.equal(r.days[0].studyAnswer, null, 'no fabricated zero before collection began');
assert.equal(r.coverage, 1);
assert.equal(r.metrics.views, 7);
assert.equal(r.metrics.duration, 300 / 7, 'short openings must not be discarded');
assert.equal(r.metrics.accounts, 2, 'identity is the path, not untrusted visitorId');
assert.equal(r.metrics.browsers, 1);
assert.equal(r.metrics.returning, 1);
assert.equal(r.overlap, 1);
assert.deepEqual(r.home, [{ key: 'math', total: 7, quick: 5, subjects: 2, extra: 0 }]);
assert.equal(r.week[5][0], 6);
assert.equal(r.week[4][7], 1);
assert.equal(r.metrics.visits, 5, 'join adjacent openings across midnight, split after exactly 30 idle minutes');
assert.equal(r.metrics.pagesPerVisit, 7 / 5);
assert.equal(r.hours[0], 4);
assert.equal(r.pages.find(p => p.key === 'index').views, 3);
assert.equal(r.sources.other, 7);
assert.equal(r.metrics.lcp, 1700);
assert.equal(r.metrics.lcpCount, 4);
assert.equal(r.metrics.inp, 220);
assert.equal(r.metrics.cls, 0.03);
assert.equal(r.metrics.clsCount, 5, 'zero shift is a valid sample');
const unsupported = S.summarize({ webVitals: {
    [S.isoDay(day)]: { guest: { a: { ...vitals(0, 0, 0), clsSupported: false } } }
} }, day, day);
assert.equal(unsupported.metrics.cls, null);
assert.equal(unsupported.metrics.navigationMs, 200);
assert.equal(r.metrics.failedResources, 3);
assert.equal(r.metrics.failedLoads, 1);
const partialDay = S.comparePeriods(raw, S.period(day, day), midnight + 2.5 * 3600000);
assert.deepEqual(partialDay.current.hours.slice(0, 5), [4, 2, 0, null, null]);
assert.equal(partialDay.previous.hours[23], 1);
const hoursCsv = S.exportCsv({ current: partialDay.current });
assert.match(hoursCsv, /"Часы, МСК";"2:00"/);
assert.doesNotMatch(hoursCsv, /"Часы, МСК";"3:00"/);
assert.match(hoursCsv, /"Замеров · INP, мс";4/);
assert.equal(r.qualityDevices[0].key, 'mobile');
assert.equal(r.metrics.topicViews, 4);
assert.equal(r.metrics.engaged, 1);
assert.equal(r.metrics.topicDuration, 20);
assert.equal(r.topics.length, 2, 'topic slugs can coincide across subjects');
assert.equal(r.metrics.studyStart, 3);
assert.equal(r.metrics.studyAnswer, 14);
assert.equal(r.metrics.bookmarkOpen, 0);
assert.equal(r.metrics.searches, 8);
assert.equal(r.metrics.opened, 4, 'clicks must not count as additional searches');
assert.equal(r.metrics.searchErrors, 1);
assert.equal(r.metrics.formulas, 4);
assert.equal(r.metrics.empty, 2);
assert.equal(r.search.find(row => row.key === 'formula').opened, 1);
const csv = S.exportCsv(result, { 'physics-10': { gas: '=1+2' }, math: { gas: 'Имя; "термин"\nтема' } });
assert.ok(csv.startsWith('\uFEFF'));
assert.ok(csv.includes('"\u0027=1+2"'));
assert.ok(csv.includes('"Имя; ""термин"" тема"'));
assert.doesNotMatch(JSON.stringify(result) + csv, /private|untrusted-field|secret-query|user-name|Not public|userA|userB|__proto__/);
const englishCsv = S.exportCsv(result, { 'physics-10': { gas: '=1+2' }, math: { gas: '3.2 Векторы / направленные отрезки' } }, 'en');
assert.ok(englishCsv.startsWith('\uFEFF"From","To","Group","Section","Metric","Value"\r\n'));
assert.ok(englishCsv.includes('"\u0027=1+2"'));
assert.ok(englishCsv.includes('"3.2 Vectors and directed line segments"'));
assert.doesNotMatch(englishCsv, /[а-яё]|secret-query|userA|userB|private/i);
assert.match(englishCsv, /"Samples · INP, ms",4/);
const seriesValues = (value, delimiter) => value.trim().split('\r\n').slice(1).map(row =>
    Number(row.slice(row.lastIndexOf(delimiter) + 1).replace(',', '.')));
assert.deepEqual(seriesValues(csv, ';'), seriesValues(englishCsv, ','));
assert.equal(S.topicName({ scope: 'math', id: 'new' }, { math: { new: 'Новый заголовок' } }, 'en'), 'Новый заголовок');
assert.equal(S.topicName({ scope: 'math', id: 'missing' }, {}, 'en'), 'Untitled topic');
const noHistory = S.comparePeriods({ usageCounters: raw.usageCounters }, S.period(day, day, false));
assert.equal(noHistory.previous, null);
assert.equal(noHistory.current.metrics.views, null, 'failed reads must not look like no traffic');
assert.equal(noHistory.current.metrics.studyStart, 3);
if (process.env.ALMANION_TEST_SITE) {
    const catalog = JSON.parse(fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, 'admin-topics.json'), 'utf8'));
    assert.match(catalog['physics-10']['osnovnye-polozheniya-mkt'], /Основные положения/);
    assert.equal(catalog['russian-ege']['stress-nouns'], 'Имена существительные');
    assert.ok(!catalog['russian-ege']['stress-001']);
}
console.log('admin reports: calendar, visits, coverage, metrics and aggregate-only CSV passed');
