(function () {
    'use strict';
    const M = window.PhysicsForecast;
    const $ = id => document.getElementById(id);
    const confirmations = {
        liquidity: 'Включить пополнение заявок на продажу из резерва площадки?',
        lock: 'Закрыть торги и снять оставшиеся заявки?',
        void: 'Отменить прогноз и вернуть очки за все сделки по нему?'
    };
    const clean = text => text.trim().replace(/\s+/gu, ' ');

    window.createForecastAdmin = function ({ now, formatDate, phaseLabel, selectMarket, send }) {
        const panel = $('ownerTools'), form = $('createRound'), template = $('eventTemplate');
        const editTime = $('manageDeadline'), deadlineEditor = $('editDeadline');
        const confirmation = $('confirmAction'), resultFields = $('resultFields');
        const resultNote = $('resultNote'), resultUrl = $('resultUrl');
        const actions = panel.querySelector('.forecast-manager-actions');
        const commands = () => [...actions.querySelectorAll('[data-command]')];
        const localMinute = at => M.dayKey(at) + 'T' + window.ForecastLedger.time.format(at);
        let current, markets = [], creating = false, busy = false, disabled = true, pending = null, initialized = false;
        resultNote.maxLength = M.RESULT_NOTE_LIMIT;
        resultUrl.maxLength = M.RESULT_URL_LIMIT;
        const composer = window.createForecastComposer({
            now, selectMarket, send,
            onDraftChange: dirty => { $('showCreate').textContent = dirty ? 'Черновик' : 'Новое событие'; }
        });
        const { resetForm } = composer;

        function setWinners(market) {
            for (const old of actions.querySelectorAll('[data-winner]')) old.remove();
            const cancel = actions.querySelector('[data-command="void"]');
            for (const side of market.sides) {
                const button = document.createElement('button');
                button.type = 'button'; button.className = 'forecast-secondary';
                button.dataset.command = side; button.dataset.winner = '';
                button.textContent = 'Итог «' + market.answers[side] + '»'; actions.insertBefore(button, cancel);
            }
        }
        function dismiss() {
            pending = null;
            confirmation.hidden = true;
            confirmation.reset();
            resultFields.hidden = resultFields.disabled = true;
            $('confirmText').textContent = '';
            resultNote.setCustomValidity('');
            resultUrl.setCustomValidity('');
        }
        function displayMode() {
            const create = creating || !current;
            $('showManage').disabled = !current || busy;
            $('showCreate').disabled = busy;
            $('showManage').setAttribute('aria-pressed', String(!create));
            $('showCreate').setAttribute('aria-pressed', String(create));
            $('manageRound').hidden = create;
            form.hidden = !create;
        }
        function setMode(create) {
            creating = create;
            composer.cancelClear();
            dismiss();
            $('adminFeedback').textContent = '';
            displayMode();
        }
        function canApply(kind, phase) {
            if (!current) return false;
            if (kind === 'liquidity') return phase === 'open' && !current.liquidity;
            if (kind === 'lock') return phase === 'open';
            if (kind === 'void') return phase === 'open' || phase === 'lock';
            return current.sides.includes(kind) && phase === 'lock' && now() >= current.eventEnd - M.DAY;
        }
        function anotherPending() {
            return markets.find(m => m.id !== current?.id && M.status(m, now()) === 'lock' && now() >= m.eventEnd - M.DAY);
        }
        let shownId = '', shownDeadline = null;
        function render(owner, selected, ordered, saving, connected) {
            panel.hidden = !owner;
            if (!owner) return;
            current = selected;
            markets = ordered;
            busy = saving;
            disabled = busy || !connected;
            if (!initialized) {
                composer.connect(M.OWNER);
                creating = !current;
                initialized = true;
            }
            displayMode();
            composer.render(ordered, busy, connected);
            if (!current) { dismiss(); return; }
            const phase = M.status(current, now());
            if (shownId !== current.id || shownDeadline !== current.endAt) {
                if (shownId !== current.id) setWinners(current);
                shownId = current.id; shownDeadline = current.endAt;
                deadlineEditor.open = false; editTime.value = localMinute(current.endAt); editTime.setCustomValidity('');
            }
            deadlineEditor.hidden = phase !== 'open';
            $('deadlineForm').querySelector('button').disabled = disabled;
            editTime.disabled = busy;
            editTime.min = localMinute((Math.floor(now() / 60000) + 1) * 60000);
            editTime.max = localMinute(current.eventEnd);
            $('manageTitle').textContent = current.question;
            $('manageCriteria').textContent = current.criteria;
            $('manageCriteria').hidden = !current.criteria;
            const { note, url } = current.resolution || {};
            $('manageResultNote').textContent = note || '';
            $('manageResultNote').hidden = !note;
            const source = $('manageResultSource');
            source.hidden = !url;
            if (url) source.href = url;
            else source.removeAttribute('href');
            const status = phase === 'lock' && now() < current.eventEnd - M.DAY ? 'Итог можно указать в день события' : phaseLabel(current, phase);
            $('manageStatus').textContent = status + (phase === 'open' ? ' до ' + (current.endAt === current.eventEnd ? 'полуночи мск' : window.ForecastLedger.cutoff(current.endAt, current.date)) : '');
            for (const button of commands()) {
                const kind = button.dataset.command;
                button.hidden = !canApply(kind, phase) || (kind === 'liquidity' && disabled);
                button.disabled = disabled;
            }
            if (pending && (pending.day !== current.id || !canApply(pending.kind, phase))) dismiss();
            $('confirmGo').disabled = disabled;
            $('confirmBack').disabled = busy;
            resultFields.disabled = resultFields.hidden || busy;
            $('repeatEvent').disabled = busy;
            $('nextPending').hidden = !anotherPending();
            $('nextPending').disabled = busy;
        }
        let replacing = false;
        function reset(discardDraft) {
            if (replacing) { window.AdminUI.dismiss(); replacing = false; }
            current = null; markets = []; creating = busy = initialized = false; disabled = true;
            dismiss(); composer.disconnect(discardDraft); panel.hidden = true; shownId = ''; shownDeadline = null;
            $('adminFeedback').textContent = $('manageCriteria').textContent = '';
            $('manageTitle').textContent = $('manageStatus').textContent = '';
        }
        $('showCreate').addEventListener('click', () => { setMode(true); template.focus(); });
        $('showManage').addEventListener('click', () => setMode(false));
        $('nextPending').addEventListener('click', () => { const next = anotherPending(); if (next) selectMarket(next.id); });
        $('repeatEvent').addEventListener('click', async () => {
            if (!current || busy || replacing) return;
            if (composer.replacesDraft(current)) {
                const source = current;
                replacing = true;
                const agreed = await window.AdminUI.confirm('Вместо сохранённого вопроса появится копия прогноза «' + source.question + '».',
                    { title:'Заменить черновик?', confirmLabel:'Заменить', danger:true });
                replacing = false;
                if (!agreed || current !== source || busy) return;
            }
            setMode(true);
            composer.repeat(current);
        });
        editTime.addEventListener('input', () => editTime.setCustomValidity(''));
        $('deadlineForm').addEventListener('submit', event => {
            event.preventDefault();
            if (disabled || !current || M.status(current, now()) !== 'open') return;
            const [day, time] = editTime.value.split('T'), endAt = M.deadline(day, time);
            if (!M.validDeadline(endAt, now(), current.eventEnd)) {
                editTime.setCustomValidity('Выбери будущее время в пределах даты события.'); editTime.reportValidity(); return;
            }
            if (endAt !== current.endAt) send({ kind: 'deadline', day: current.id, endAt });
            else deadlineEditor.open = false;
        });
        actions.addEventListener('click', event => {
            const button = event.target.closest('[data-command]');
            if (!button || !current || disabled || panel.hidden) return;
            const kind = button.dataset.command;
            if (!canApply(kind, M.status(current, now()))) return;
            if (!confirmation.hidden && pending?.kind === kind) {
                (resultFields.hidden ? $('confirmBack') : resultNote).focus();
                return;
            }
            dismiss();
            pending = { kind, day: current.id };
            const message = confirmations[kind] || 'Объявить итог «' + current.answers[kind] + '» и начислить выплаты?';
            $('confirmText').textContent = current.question + ' · ' + formatDate(current.date) + '. ' + message;
            confirmation.hidden = false;
            const evidence = kind === 'void' || current.sides.includes(kind);
            resultFields.hidden = resultFields.disabled = !evidence;
            $('resultNoteLabel').textContent = kind === 'void' ? 'Причина отмены' : 'Что произошло';
            resultNote.placeholder = kind === 'void' ? 'Почему нельзя определить исход' : 'Коротко опиши факт по условиям прогноза';
            (evidence ? resultNote : $('confirmBack')).focus();
        });
        $('confirmBack').addEventListener('click', () => {
            const button = commands().find(b => b.dataset.command === pending?.kind);
            dismiss(); button?.focus();
        });
        for (const field of [resultNote, resultUrl]) field.addEventListener('input', () => field.setCustomValidity(''));
        confirmation.addEventListener('submit', async event => {
            event.preventDefault();
            const command = pending;
            if (!command || current?.id !== command.day || disabled || !canApply(command.kind, M.status(current, now()))) return;
            const payload = { ...command };
            if (!resultFields.hidden) {
                const note = clean(resultNote.value), url = resultUrl.value.trim();
                if (!note || note.length > M.RESULT_NOTE_LIMIT) {
                    resultNote.setCustomValidity('Заполни короткое пояснение.'); resultNote.reportValidity(); return;
                }
                if (url && !M.resultSource(url)) {
                    resultUrl.setCustomValidity('Введи ссылку целиком, начиная с https:// или http://.'); resultUrl.reportValidity(); return;
                }
                payload.resultNote = note;
                if (url) payload.resultUrl = url;
            }
            const saved = await send(payload);
            if (pending !== command) return;
            if (saved) dismiss();
            else if (document.activeElement === document.body) $('confirmGo').focus();
        });
        return { render, reset, resetForm, showSelected: () => setMode(false) };
    };
}());
