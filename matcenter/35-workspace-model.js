/* Pure, backward-compatible helpers. No series are inferred from legacy rows. */
(function (root) {
    'use strict';
    function text(value) { return String(value == null ? '' : value).trim(); }
    function normalize(value) { return text(value).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' '); }
    function date(value) {
        let raw = text(value);
        const ru = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
        if (ru) raw = ru[3] + '-' + ru[2] + '-' + ru[1];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '';
        const parsed = new Date(raw + 'T12:00:00Z');
        return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw ? raw : '';
    }
    function series(task) {
        const raw = task.series && typeof task.series === 'object' ? task.series : task;
        const id = text(raw === task ? task.seriesId : raw.id);
        // A deliberate opt-in, never the sheet name, task status or a guessed date.
        if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return null;
        return { id, title: text(raw === task ? task.seriesTitle : raw.title).slice(0, 160) || 'Серия ' + id,
            date: date(raw === task ? task.seriesDate : raw.date), year: text(raw === task ? task.academicYear : raw.year).slice(0, 30) };
    }
    function seriesKey(task) {
        const item = series(task);
        return item ? JSON.stringify([task.grade, Number(task._endpointIdx) || 0, item.id]) : '';
    }
    function parts(task) {
        if (!series(task) || !text(task.taskId)) return [];
        const year = series(task)?.year || text(task.academicYear);
        if (!/^(\d{4})[/-](\d{4})$/.test(year) || Number(year.slice(0, 4)) < 2026
            || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) return [];
        let values = task.parts;
        if (typeof values === 'string') {
            try { values = JSON.parse(values); } catch (_) { values = values.split(/[,;\s]+/); }
        }
        if (!Array.isArray(values) || values.length > 30) return [];
        return Array.from(new Set(values.map(text).filter(value => /^[a-zа-яё0-9]{1,8}$/i.test(value))));
    }
    function identity(task) {
        return JSON.stringify([Number(task._endpointIdx) || 0, task.grade,
            task.taskId || [task.sourceSheet || '', series(task)?.id || '', String(task.numberText || task.number)]]);
    }
    function seriesList(tasks, grade) {
        const items = new Map();
        tasks.forEach(task => {
            if (task.grade !== grade || !Number.isInteger(task.number)) return;
            const item = series(task), key = seriesKey(task);
            if (!item) return;
            if (!items.has(key)) items.set(key, { ...item, key, tasks: [] });
            items.get(key).tasks.push(task);
        });
        return Array.from(items.values()).sort((a, b) =>
            b.year.localeCompare(a.year, 'ru', { numeric: true }) || b.date.localeCompare(a.date)
            || b.title.localeCompare(a.title, 'ru', { numeric: true }) || b.id.localeCompare(a.id, 'ru', { numeric: true }));
    }
    function initialGrade(saved, home) {
        const allowed = ['grade-9', 'grade-10', 'grade-11', 'grade-summer-9-10', 'grade-summer-10-11', 'grade-camp-2026'];
        if (allowed.includes(saved)) return saved;
        return ['9', '10', '11'].includes(home) ? 'grade-' + home : 'grade-10';
    }
    function stem(word) {
        if (word.length < 4) return word;
        const endings = ['ениями','аниями','ностью','ностями','ениями','аниях','ениях','ением','анием','остей','ости','ость','ения','ание','ению','анию','ами','ями','ими','ыми','ого','его','ому','ему','ться','ах','ях','ам','ям','ым','им','ых','их','ов','ев','ой','ей','ую','юю','ся','сь','ть','ти','ый','ий','ые','ие','ая','яя','ое','ее','а','я','у','ю','е','о','и','ы'];
        const ending = endings.find(e => word.endsWith(e) && word.length - e.length >= 3);
        return ending ? word.slice(0, -ending.length) : word;
    }
    const index = new WeakMap();
    function indexed(task) {
        const source = normalize([task.numberText, task.description, task.hint, series(task)?.title].join(' '));
        const cached = index.get(task);
        if (cached?.source === source) return cached;
        const entry = { source, stems: new Set((source.match(/[а-яa-z]+/g) || []).map(stem)) };
        index.set(task, entry);
        return entry;
    }
    let lastQuery, ranges;
    function numberRanges(q) {
        if (q === lastQuery) return ranges;
        lastQuery = q;
        ranges = [];
        for (const item of q.split(',')) {
            const m = item.trim().match(/^(?:с\s+(?=\d+\s+по\s+)|№№?\s*|#\s*|задач[аи]\s+)?(\d+(?:\.\d+)?)(?:\s*(?:[-–—−]|\sпо\s)\s*[№#]?\s*(\d+(?:\.\d+)?))?$/);
            if (!m) return ranges = null;
            const a = +m[1], b = +(m[2] || m[1]);
            ranges.push([Math.min(a,b), Math.max(a,b)]);
        }
        return ranges;
    }
    function matches(task, query) {
        const q = normalize(query);
        if (!q) return true;
        // Numbers are exact: 12 must not silently find 112 or numbers in a hint.
        const numbers = numberRanges(q);
        // Half-integer labels in the summer archive are section headings.
        if (numbers) return numbers.some(([a,b]) => a === b ? task.number === a :
            Number.isInteger(task.number) && a <= task.number && task.number <= b);
        const data = indexed(task);
        const tokens = Array.from(q.matchAll(/"([^"]+)"|(\S+)/g));
        return tokens.every(match => {
            if (match[1]) return data.source.includes(match[1]);
            const token = match[2];
            if (data.source.includes(token)) return true;
            return /^[а-яa-z]{4,}$/.test(token) && data.stems.has(stem(token));
        });
    }
    // Classification is display metadata. Never include a topic in the task's
    // identity, progress keys, source text or print payload.
    const subjects = {
        'Г': 'Геометрия', 'КГ': 'Комбогеометрия', 'К': 'Комбинаторика',
        'АТЧ': 'Алгебра и теория чисел', 'МатАн': 'Математический анализ',
        'ЛА': 'Линейная алгебра', 'Др': 'Другие задачи'
    };
    // Reviewed against the 2026/27 worksheets. Gaps are intentional. Never
    // apply a number to another year, a different source or a legacy archive.
    const tenth = {
        'Г': [[16,20],[36,38],[46,50],[56,59],[78,80],[88,94],[100,104],[110,112],114,116,117,[121,124],[154,160],191,211,215,218,225,230,232,236,[239,244],[256,258],[267,271],[279,282]],
        'КГ': [21,22,39,95,96,106,118,125,[161,163],166,167,189,235,246,247],
        'К': [60,105,115,119,126,127,164,165,168,212,[219,221],224,226,228,229,233,237,245,249,252,[272,274],283,284],
        'МатАн': [54,55,61,86,97,98,177,178,248,254,255,277,289],
        'АТЧ': [[23,25],[40,45],[51,53],[62,65],[81,85],87,99,[107,109],113,120,[128,130],[169,176],180,186,187,200,213,214,216,217,222,223,227,231,234,238,250,251,253,259,260,275,276,278,[285,288],290]
    };
    function inRanges(number, ranges) {
        return ranges.some(r => Array.isArray(r) ? number >= r[0] && number <= r[1] : number === r);
    }
    function subject(task) {
        return Object.prototype.hasOwnProperty.call(subjects, task.subject) ? task.subject : autoSubject(task);
    }
    function autoSubject(task) {
        const n = task.number;
        if (!Number.isInteger(n)) return '';
        if (task.grade === 'grade-10' && task.taskId === 'g10-2026-t' + String(n).padStart(3, '0')) {
            for (const [code,ranges] of Object.entries(tenth)) if (inRanges(n,ranges)) return code;
        }
        if (task.grade === 'grade-summer-9-10' && n >= 9 && n <= 59) {
            if (n <= 13) return 'К';
            if (n >= 41) return 'Г';
            return n >= 20 && n <= 22 ? 'МатАн' : 'АТЧ';
        }
        if (task.grade === 'grade-camp-2026' && n >= 1 && n <= 134) {
            if (inRanges(n,[84,85,92,93,99,100,[104,106],110,111,118,119,121,[124,126],131,132,133,134])) return 'ЛА';
            if (inRanges(n,[98,127,129])) return 'К';
            if (n === 117 || n === 128) return 'КГ';
            return 'АТЧ';
        }
        const s = normalize(task.description);
        if (/линейн[а-я]* (?:пространств|независим)|матриц|базис|подпространств|определител[ья]/.test(s)) return 'ЛА';
        if (/\\(?:int|lim|iint|infty)\b|производн|интеграл|непрерывн|сходимост|сходится|предел последовательности/.test(s)) return 'МатАн';
        if (/покрыть|разреза|замост|триангуляц|выпукл[а-я]* оболоч|(?:точ[ек]|прям[а-я]*) на плоскости|на плоскости.{0,80}(?:несколько|раскра|отмечено|дано \W*n )/.test(s)) return 'КГ';
        if (/треугольни|угольник|окружност|биссектрис|касательн|перпендикуляр|параллел|трапеци|эллипс|геометрическ|тетраэдр|сфер[аыуе]|пирамид|ромб|\\angle|\\perp/.test(s)) return 'Г';
        if (/граф[аеуом ]|граф$|ребер|клет[ко]|таблиц|раскра|игрок|выигр|на доске|фиш[ке]|монет|перестанов|гирек|команд|вариант|способ|сколькими|по кругу|шахмат|выбирают|разбиени/.test(s)) return 'К';
        if (/числ|делит|кратн|неравенств|уравнени|многочлен|прогресси|функци|последовательност|\\(?:frac|sqrt|sum|prod|ge|le)|[=<>≥≤]/.test(s)) return 'АТЧ';
        return 'Др';
    }
    function parseQuery(value) {
        const raw = text(value);
        const prefix = raw.match(/^(\S+)\s+(.+)$/);
        // A lowercase «к» is usually a preposition, not a combinatorics filter.
        const code = prefix && Object.keys(subjects).find(key => key === prefix[1] ||
            (key.length > 1 && normalize(key) === normalize(prefix[1])));
        return {subject:code || '', text:normalize(code ? prefix[2] : raw)};
    }
    const api = { series, seriesKey, identity, seriesList, initialGrade, matches, numberRanges, parseQuery, normalize, date, parts, subjects, subject, autoSubject, stem };
    root.MatcenterWorkspaceModel = api;
    if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
