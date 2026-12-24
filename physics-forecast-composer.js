(function () {
    'use strict';
    const M = window.PhysicsForecast;
    const $ = id => document.getElementById(id);
    const templateGroups = {
        'Уроки': [
            { label: 'Работа по физике', ...M.physics },
            {
                label: 'Домашнее задание',
                question: 'Зададут ли домашнюю работу по геометрии?',
                criteria: '«Да», если к концу дня в электронном дневнике под сегодняшним уроком геометрии появится задание для всего класса.'
            },
            {
                label: 'Задачи по геометрии',
                question: 'Сколько задач разберут у доски на первом уроке геометрии?',
                answers: ['Ни одной', '1–2 задачи', '3–4 задачи', '5 и больше'],
                criteria: 'Считаем разные задачи, решение которых довели до ответа у доски за этот урок. Два способа решения одной задачи считаются за одну. Если урок отменят, прогноз отменяется.'
            },
            {
                label: 'Опыт по химии',
                question: 'Кто проведёт первый опыт на уроке химии?',
                answers: ['Учитель', 'Ученики', 'Опыта не будет'],
                criteria: 'Берём первый опыт, который проведут в классе в день события. Если хотя бы один ученик сам выполняет опыт, выбираем «Ученики». Видеозапись опыта не учитывается. Если урок отменят, прогноз отменяется.'
            }
        ],
        'Кружки и события': [
            {
                label: 'Объём серии',
                question: 'Сколько задач будет в новой серии маткружка?',
                answers: ['До 5 включительно', '6–8', '9–11', '12 и больше'],
                criteria: 'Считаем пронумерованные задачи в первой серии, выданной в день занятия. Подпункты одного номера считаются за одну задачу. Если серию не выдадут, прогноз отменяется.'
            },
            {
                label: 'Посещаемость кружка',
                question: 'Сколько учеников придёт на математический кружок?',
                answers: ['До 10 включительно', '11–20', '21 и больше'],
                criteria: 'Считаем учеников в аудитории через десять минут после начала занятия. Ведущие кружка в подсчёт не входят. Если занятие отменят, прогноз отменяется.'
            },
            {
                label: 'Начало концерта',
                question: 'Когда начнётся школьный концерт?',
                answers: ['Вовремя или раньше', 'На 1–10 минут позже', 'Больше чем на 10 минут позже'],
                criteria: 'Сравниваем объявленное время с минутой первого приветствия ведущего со сцены. Используем часы и минуты без секунд. Если в этот день концерт не состоится, прогноз отменяется.'
            }
        ],
        'Спорт': [
            {
                label: 'Школьный матч',
                question: 'Выиграет ли 10-1 матч?',
                criteria: 'Берём официальный результат первого матча класса в этот день, включая дополнительное время и пенальти. Ничья означает «Нет». Если матч не завершится в этот день, прогноз отменяется.'
            },
            {
                label: 'Итог матча',
                question: 'Чем закончится первый футбольный матч нашего класса?',
                answers: ['Победа класса', 'Ничья', 'Победа соперника'],
                criteria: 'Берём счёт по окончании основного времени, включая добавленные минуты. Дополнительные таймы и серия пенальти в итог не входят. Если матч в этот день не доиграют до конца основного времени, прогноз отменяется.'
            },
            {
                label: 'Голы в матче',
                question: 'Сколько голов забьют обе команды в первом матче нашего класса?',
                answers: ['0 голов', '1–2 гола', '3–4 гола', '5 и больше'],
                criteria: 'Складываем голы обеих команд к концу основного времени, включая добавленные минуты. Голы в серии пенальти не учитываются. Если основное время не доиграют в этот день, прогноз отменяется.'
            }
        ],
        'Погода': [
            {
                label: 'Температура в полдень',
                question: 'Какую температуру покажет уличный термометр у школы в полдень?',
                answers: ['Ниже 0 °C', 'От 0 до +10 °C включительно', 'Выше +10 °C'],
                criteria: 'Берём показание на первом фото уличного термометра у главного входа, сделанном с 12:00 до 12:10. Если фото нет, прогноз отменяется.'
            },
            {
                label: 'Осадки на перемене',
                question: 'Будут ли осадки в начале большой перемены?',
                criteria: 'Смотрим у главного входа сразу после звонка на первую большую перемену. «Да», если в этот момент идёт дождь, снег или град. Лужи и снег на земле не считаются. Если никто не проверил, прогноз отменяется.'
            }
        ]
    };
    const clean = text => text.trim().replace(/\s+/gu, ' ');

    const ledger = window.ForecastLedger;
    window.renderForecastPreview = function ({ question, answers, criteria, eventEnd, endAt }) {
        const day = eventEnd && M.dayKey(eventEnd - 1);
        $('creatorQuestion').textContent = question || 'Здесь появится ваш вопрос';
        $('creatorCondition').textContent = criteria || '';
        $('creatorTiming').textContent = day ? ledger.date(day) + ' · Торги до ' +
            (endAt === eventEnd ? 'полуночи мск' : ledger.cutoff(endAt, day)) : 'Выберите дату';
        $('creatorAnswers').replaceChildren(...Object.values(answers).map((label, index) => {
            const item = document.createElement('li');
            item.textContent = label || 'Вариант ' + (index + 1);
            return item;
        }));
    };

    // One editable question per tab. Keep the model independent of previews,
    // pending commands and the public journal, including when storage is denied.
    const draftKey = 'almanion:forecast:composer:v1';
    let cachedDraft, temporary = false;
    function storeDraft(value) {
        cachedDraft = value;
        try {
            if (value) sessionStorage.setItem(draftKey, JSON.stringify(value));
            else sessionStorage.removeItem(draftKey);
            temporary = false;
        } catch {
            temporary = true;
            try { sessionStorage.removeItem(draftKey); } catch { /* Memory only. */ }
        }
    }
    function readDraft() {
        if (cachedDraft === undefined) {
            try { cachedDraft = JSON.parse(sessionStorage.getItem(draftKey)); }
            catch { storeDraft(null); }
        }
        return cachedDraft;
    }
    function validCustom(value) {
        const text = (item, limit) => typeof item === 'string' && item.length <= limit;
        return value === null || (value && text(value.question, M.QUESTION_LIMIT) && text(value.criteria, M.CRITERIA_LIMIT)
            && Array.isArray(value.answers) && value.answers.length >= 2 && value.answers.length <= M.SIDE_IDS.length
            && value.answers.every(label => text(label, M.ANSWER_LIMIT)));
    }

    window.createForecastComposer = function ({ now, selectMarket, send, onDraftChange }) {
        const form = $('createRound'), date = $('newDay'), clockInput = $('newTime');
        const template = $('eventTemplate'), question = $('eventQuestion'), criteria = $('newCriteria');
        const addAnswer = $('addAnswer'), editor = $('answerEditor');
        const dateButtons = [...form.querySelectorAll('[data-offset]')];
        const clear = $('clearDraft'), keep = $('keepDraft'), message = $('draftMessage'), submit = form.querySelector('[type="submit"]');
        let markets = [], disabled = true, author = '', dirty = false, clearing = false;
        question.maxLength = M.QUESTION_LIMIT;
        criteria.maxLength = M.CRITERIA_LIMIT;
        const presets = new Map();
        for (const [groupLabel, items] of Object.entries(templateGroups)) {
            const group = document.createElement('optgroup');
            group.label = groupLabel;
            for (const item of items) {
                presets.set(item.label, item);
                group.append(new Option(item.label, item.label));
            }
            template.append(group);
        }

        function answerInputs() { return [...editor.querySelectorAll('textarea')]; }
        // On browsers without field-sizing, measure again when a hidden editor
        // opens or the phone rotates as well as when the text changes.
        const autoFit = !CSS.supports('field-sizing', 'content');
        function fitFields() {
            if (!autoFit || !form.clientWidth) return;
            const fields = [question, ...answerInputs()];
            for (const field of fields) field.style.height = 'auto';
            const heights = fields.map(field => field.scrollHeight + field.offsetHeight - field.clientHeight);
            fields.forEach((field, i) => { field.style.height = heights[i] + 'px'; });
        }
        if (autoFit && typeof ResizeObserver === 'function') {
            let width = 0;
            new ResizeObserver(([entry]) => {
                if (width === entry.contentRect.width) return;
                width = entry.contentRect.width;
                fitFields();
            }).observe(form);
        }
        // A software keyboard can shrink only the visual viewport. Keep the
        // focused editor between the dialog header and the keyboard, including
        // when an answer wraps onto a new line or the keyboard pans the page.
        const dialog = form.closest('dialog'), viewport = window.visualViewport;
        const surface = dialog || form;
        let viewportFrame = 0;
        function fitViewport() {
            viewportFrame = 0;
            const { height, offsetTop, scale } = viewport;
            const keyboard = innerHeight - height > 90 && scale <= 1.05 && (dialog ? dialog.open : !!form.clientWidth);
            surface.toggleAttribute('data-keyboard', keyboard);
            if (!keyboard) return;
            surface.style.setProperty('--editor-height', height + 'px');
            surface.style.setProperty('--editor-top', offsetTop + 'px');
            const field = document.activeElement;
            if (!form.contains(field) || !field.matches('input, textarea, select')) return;
            const bounds = field.getBoundingClientRect();
            const top = dialog ? dialog.querySelector('header, .forecast-section-head').getBoundingClientRect().bottom + 6 : offsetTop + 10;
            const bottom = offsetTop + height - 12;
            if (bounds.top < top || bounds.bottom > bottom) {
                (dialog || window).scrollBy({top:bounds.top - top - Math.max(0, (bottom - top - bounds.height) / 2), behavior:'instant'});
            }
        }
        function queueViewport() {
            if (!viewportFrame && (surface.hasAttribute('data-keyboard') || innerHeight - viewport.height > 90)) {
                viewportFrame = requestAnimationFrame(fitViewport);
            }
        }
        if (viewport) {
            viewport.addEventListener('resize', queueViewport);
            viewport.addEventListener('scroll', queueViewport);
            form.addEventListener('focusin', queueViewport);
            form.addEventListener('input', queueViewport);
            dialog?.addEventListener('close', queueViewport);
        }
        const draft = $('forecastDraft');
        if (draft) draft.open = window.matchMedia('(min-width: 1000px)').matches;
        function previewDraft() {
            if (!draft) return;
            window.renderForecastPreview({
                question: clean(question.value), criteria: clean(criteria.value), answers: answerInputs().map(input => clean(input.value)),
                eventEnd: date.value && M.endOfDay(date.value), endAt: date.value && M.deadline(date.value, clockInput.value)
            });
        }
        let customDraft = null;
        function draftStatus() {
            const expired = date.value && !M.validDeadline(M.deadline(date.value, clockInput.value), now(), M.endOfDay(date.value));
            const text = clearing ? 'Удалить черновик?' : expired ? 'Выбери новую дату или время по Москве.'
                : temporary ? 'Черновик доступен до обновления страницы.'
                : dirty ? 'Черновик сохранён в этой вкладке.' : 'Черновик сохраняется в этой вкладке.';
            if (message.textContent !== text) message.textContent = text;
            submit.disabled = disabled || clearing;
            clear.hidden = !dirty;
            keep.hidden = !clearing;
            clear.textContent = clearing ? 'Удалить' : 'Очистить';
            clear.setAttribute('aria-label', clearing ? 'Удалить черновик' : 'Очистить черновик');
        }
        function markDraft(value) {
            if (value !== dirty) onDraftChange(value);
            dirty = value; clearing = false;
            draftStatus();
        }
        function saveDraft() {
            if (!author) return;
            const changed = Boolean(template.value || clockInput.value || date.value !== M.dayKey(now()) ||
                (customDraft && (customDraft.question || customDraft.criteria ||
                    JSON.stringify(customDraft.answers) !== JSON.stringify(Object.values(M.DEFAULT_ANSWERS)))));
            storeDraft(changed ? { uid:author, day:date.value, time:clockInput.value, template:template.value, custom:customDraft } : null);
            markDraft(changed);
        }
        function applyTemplate() {
            const chosen = presets.get(template.value) || customDraft;
            question.value = chosen?.question || '';
            criteria.value = chosen?.criteria || '';
            question.setCustomValidity('');
            setAnswers(chosen?.answers);
        }
        function connect(uid) {
            if (author === uid) return;
            author = uid;
            clearForm();
            const saved = readDraft();
            if (!saved) return;
            if (saved.uid !== uid || !validCustom(saved.custom) || (saved.template !== '' && !presets.has(saved.template)) ||
                typeof saved.day !== 'string' || (saved.day !== '' && !Number.isFinite(M.endOfDay(saved.day))) ||
                typeof saved.time !== 'string' || !Number.isFinite(M.deadline(saved.day || M.dayKey(now()), saved.time))) {
                storeDraft(null);
                return;
            }
            customDraft = saved.custom;
            template.value = saved.template;
            date.value = saved.day;
            clockInput.value = saved.time;
            applyTemplate(); syncDate(); markDraft(true);
        }
        function disconnect(discard = false) {
            if (discard) storeDraft(null);
            author = ''; markets = []; disabled = true;
            clearForm();
        }
        function rememberCustomDraft() {
            template.value = '';
            customDraft = {
                question: question.value,
                criteria: criteria.value,
                answers: answerInputs().map(input => input.value)
            };
        }
        function setAnswers(labels = Object.values(M.DEFAULT_ANSWERS), focus = -1) {
            for (const row of editor.querySelectorAll('.forecast-answer-row')) row.remove();
            labels.forEach((label, index) => {
                const row = document.createElement('div'), input = document.createElement('textarea');
                row.className = 'forecast-answer-row';
                input.rows = 1; input.value = label; input.maxLength = M.ANSWER_LIMIT; input.required = true;
                input.setAttribute('aria-label', 'Вариант ' + (index + 1)); input.placeholder = 'Вариант ' + (index + 1);
                row.append(input);
                if (index >= 2) {
                    const remove = document.createElement('button');
                    remove.type = 'button'; remove.className = 'forecast-secondary'; remove.textContent = '×';
                    remove.setAttribute('aria-label', 'Удалить вариант ' + (index + 1));
                    remove.addEventListener('click', () => {
                        const values = answerInputs().map(el => el.value); values.splice(index, 1);
                        setAnswers(values); rememberCustomDraft(); saveDraft(); addAnswer.focus();
                    });
                    row.append(remove);
                }
                editor.insertBefore(row, addAnswer);
                if (index === focus) input.focus();
            });
            addAnswer.hidden = labels.length >= M.SIDE_IDS.length;
            fitFields();
            previewDraft();
        }
        addAnswer.addEventListener('click', () => {
            const values = answerInputs().map(el => el.value);
            if (values.length < M.SIDE_IDS.length) {
                setAnswers([...values, ''], values.length);
                rememberCustomDraft(); saveDraft();
            }
        });
        setAnswers();

        function syncDate() {
            previewDraft();
            for (const button of dateButtons) {
                button.setAttribute('aria-pressed', String(date.value === M.dayKey(now() + Number(button.dataset.offset) * M.DAY)));
            }
        }
        function render(ordered, busy, connected) {
            markets = ordered; disabled = busy || !connected;
            const today = M.dayKey(now());
            date.min = today;
            date.max = M.dayKey(now() + 31 * M.DAY);
            if (!dirty) date.value = today;
            syncDate(); draftStatus();
            $('eventFields').disabled = busy;
        }
        function clearForm() {
            form.reset();
            customDraft = null;
            if (author) date.value = M.dayKey(now());
            question.setCustomValidity(''); clockInput.setCustomValidity(''); setAnswers();
            syncDate(); markDraft(false);
        }
        function resetForm() {
            storeDraft(null);
            clearForm();
        }
        function cancelClear() {
            clearing = false;
            draftStatus();
        }
        clear.addEventListener('click', () => {
            if (!clearing) {
                clearing = true; draftStatus(); keep.focus();
                return;
            }
            resetForm();
            $('adminFeedback').textContent = '';
            if ($('creatorExisting')) $('creatorExisting').hidden = true;
            template.focus();
        });
        keep.addEventListener('click', () => { cancelClear(); clear.focus(); });
        form.addEventListener('keydown', event => {
            if (clearing && event.key === 'Escape') { event.preventDefault(); keep.click(); }
        });
        template.addEventListener('change', () => { applyTemplate(); saveDraft(); });
        form.addEventListener('input', e => {
            if (e.target === template) return;
            if (e.target === date) syncDate(); else previewDraft();
            if (e.target === date || e.target === clockInput) clockInput.setCustomValidity('');
            const editingAnswer = editor.contains(e.target);
            if (editingAnswer || e.target === question) fitFields();
            if (editingAnswer) answerInputs().forEach(input => input.setCustomValidity(''));
            if (e.target === question) question.setCustomValidity('');
            if (e.target === question || e.target === criteria || editingAnswer) rememberCustomDraft();
            saveDraft();
        });
        for (const button of dateButtons) button.addEventListener('click', () => {
            date.value = M.dayKey(now() + Number(button.dataset.offset) * M.DAY);
            clockInput.setCustomValidity('');
            syncDate(); saveDraft();
        });
        function replacesDraft(current) {
            if (!dirty) return false;
            const inputs = answerInputs();
            return Boolean(template.value && customDraft) || question.value !== current.question || criteria.value !== (current.criteria || '')
                || date.value !== current.date || M.deadline(date.value, clockInput.value) !== current.endAt
                || inputs.length !== current.sides.length || inputs.some((input, i) => input.value !== current.answers[current.sides[i]]);
        }
        function repeat(current) {
            question.value = current.question; criteria.value = current.criteria;
            question.setCustomValidity(''); clockInput.setCustomValidity('');
            setAnswers(current.sides.map(id => current.answers[id]));
            rememberCustomDraft();
            clockInput.value = current.endAt === current.eventEnd ? '' : window.ForecastLedger.time.format(current.endAt);
            const tomorrow = now() + M.DAY;
            const next = M.dayKey(Math.max(tomorrow, current.eventEnd));
            date.value = next > date.max ? M.dayKey(tomorrow) : next;
            syncDate(); saveDraft(); date.focus();
        }
        function canPublish({ question: title, endAt, eventEnd }) {
            if (!M.validDeadline(endAt, now(), eventEnd)) {
                if (form.hidden) $('adminFeedback').textContent = 'Время закрытия прошло. Измени дату или время.';
                else {
                    clockInput.setCustomValidity('Укажи будущее время закрытия по Москве.');
                    clockInput.reportValidity();
                }
                return false;
            }
            const day = M.dayKey(eventEnd - 1);
            const same = markets.find(m => m.phase !== 'void' && m.date === day && clean(m.question).toLowerCase() === title.toLowerCase());
            if (!same) return true;
            selectMarket(same.id);
            $('adminFeedback').textContent = 'Прогноз с этим вопросом на эту дату уже есть.';
            return false;
        }
        form.addEventListener('submit', e => {
            e.preventDefault();
            if (form.hidden || disabled || !author) return;
            if (clearing) { keep.focus(); return; }
            const title = clean(question.value), condition = clean(criteria.value);
            if (!title) { question.setCustomValidity('Напиши вопрос о событии.'); question.reportValidity(); return; }
            const eventEnd = M.endOfDay(date.value), endAt = M.deadline(date.value, clockInput.value);
            if (!canPublish({ question: title, endAt, eventEnd })) return;
            const inputs = answerInputs(), answers = {}, used = new Set();
            for (const [i, input] of inputs.entries()) {
                const label = clean(input.value), key = label.toLowerCase();
                if (!label || used.has(key)) {
                    input.setCustomValidity(label ? 'Такой вариант уже есть.' : 'Введи название варианта.'); input.reportValidity(); return;
                }
                answers[M.SIDE_IDS[i]] = label; used.add(key);
            }
            send({ kind: 'open', question: title, ...(condition ? { criteria: condition } : {}), eventEnd, endAt, answers, liquidity: 1 });
        });
        return { render, connect, disconnect, resetForm, repeat, canPublish, cancelClear, replacesDraft };
    };
    window.createForecastComposer.forgetDraft = () => storeDraft(null);
}());
