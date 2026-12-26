'use strict';
const S = require('../../admin-statistics.js');

function sampleStatistics(days = 14, today = S.dayNo(Date.now())) {
    const raw = { analyticsSessions: {}, webVitals: {}, usageCounters: {} };
    for (let offset = 0; offset < days; offset++) {
        const day = today - offset;
        const key = S.isoDay(day);
        const pageCount = [48, 132, 67, 104, 85, 52, 94, 61, 108, 76, 80, 52, 73, 82][offset % 14];
        const sessions = raw.analyticsSessions[key] = {};
        const vitals = raw.webVitals[key] = {};
        for (let i = 0; i < pageCount; i++) {
            const id = 'private-uid-' + (Math.floor(i / 3) % 42);
            const anonymous = (Math.floor(i / 3) % 4 === 3);
            const page = ['/physics-10.html', '/chemistry-10.html', '/', '/physics-10.html', '/math.html', '/russian-ege.html', '/'][i % 7];
            const session = {
                visitorId: id, authProvider: anonymous ? 'anonymous' : 'password', browserContext: i % 8 ? 'web' : 'telegram',
                page, pageTitle: 'Private title', startedAt: day * 86400000 + (6 + Math.floor(i / 3) % 19) * 2100000 + (i % 3) * 220000,
                device: i % 10 === 0 ? 'tablet' : i % 3 === 0 ? 'desktop' : 'mobile', referrerHost: i % 4 ? 'internal' : 'direct',
                durationSeconds: 30 + (i * 13 + offset * 37) % 340
            };
            (sessions[id] ||= {})['s' + i] = session;
            (vitals[id] ||= {})['s' + i] = {
                page, recordedAt: session.startedAt, deployment: offset < 3 ? '093a9ad1' : 'c1021eb3',
                lcp: 430 + i % 10 * 97 + offset * 43, inp: i % 2 ? 80 + offset : 0,
                cls: 0.003 * (i % 5), navigationMs: 370 + i % 5 * 85 + offset * 20, failedResources: i % 49 === 3 ? 1 : 0
            };
        }
        const n = Math.round(pageCount / 10);
        raw.usageCounters['d' + day] = {
            'physics-10': {
                samples: n * 2, 'view_opytnye-obosnovaniya-mkt': n + 4, 'engaged_opytnye-obosnovaniya-mkt': n, 'seconds_opytnye-obosnovaniya-mkt': n * 92,
                'view_metody-molekulyarnoy-fiziki': n, 'engaged_metody-molekulyarnoy-fiziki': n - 2, 'seconds_metody-molekulyarnoy-fiziki': n * 76,
                studyStart: n, studyAnswer: n * 24, studyUndo: 2, studyFinish: n - 2, studySource: 3, studyResume: 3, studyPause: 2, studyEmpty: 1,
                search_section_text_hit: n, search_section_text_empty: 2, search_section_text_open: n - 3,
                search_page_formula_hit: n - 2, search_page_formula_open: n - 3, search_page_formula_empty: 1,
                bookmarkAdd: n + 1, bookmarkRemove: 3, bookmarkOpen: n, pdfDownload: 3, pdfPrint: 2, pdfPreview: 4, copy: n, filter: 2
            },
            'chemistry-10': {
                samples: n, 'view_elektronnaya-konfiguratsiya': n - 1, 'engaged_elektronnaya-konfiguratsiya': 2,
                'seconds_elektronnaya-konfiguratsiya': n * 55, studyStart: n - 3, studyAnswer: 32, studyFinish: 2, studyResume: 1,
                search_page_text_hit: 2, search_page_text_open: 1, bookmarkAdd: 2, offlineSave: 2, pdfDownload: 2, scriptError: 1
            },
            index: {
                samples: n * 2, search_all_text_hit: n, search_all_text_open: n - 1, search_all_text_empty: 1, connectionLost: 1,
                'home_quick_physics-10': n, 'home_subjects_physics-10': n - 2, 'home_subjects_chemistry-10': 3,
                home_extra_matcenter: 2, home_quick_matcenter: 5, home_extra_games: 1
            }
        };
    }
    return raw;
}
module.exports = { sampleStatistics };
