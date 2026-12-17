// Series share the existing cards, status queue and progress keys at every width.
// Focus is temporary. It does not change the route or replace the saved view.
const MatcenterSheets = (() => {
    const groups = new WeakMap();
    let focused = null;
    // Reaching the desktop mode switch can scroll the chosen card out of view.
    // Keep an explicit choice per container, including jumps to the end of a series.
    const chosenCards = new WeakMap();
    document.addEventListener('focusin', event => {
        const card = event.target;
        if (!card.matches('.task-card[data-task-key]')) return;
        const group = groups.get(card);
        if (group) chosenCards.set(group.session.container,card);
    });
    const modes = [['reading','Чтение'], ['compact','Список'], ['focus','Фокус']];
    const icons = {
        reading: 'M12 5Q8 2 2 4v15q6-2 10 1 4-3 10-1V4q-6-2-10 1v15',
        compact: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
        focus: 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3',
        expand: 'M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7',
        shrink: 'M20 10h-6V4m0 6 7-7M4 14h6v6m0-6-7 7'
    };

    function icon(name) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + icons[name] + '"/></svg>';
    }

    function button(label, action) {
        const node = document.createElement('button');
        node.type = 'button';
        node.textContent = label;
        node.addEventListener('click', action);
        return node;
    }

    function syncModes() {
        const mode = matcenterReadingMode ? 'reading' : 'compact';
        MatcenterPhone?.syncMode(focused ? 'focus' : mode);
        document.querySelectorAll('.mc-sheet-modes button').forEach(b => {
            const active = focused && b.closest('#mcDesktopModes,.mc-focused') ? 'focus' : mode;
            b.setAttribute('aria-pressed', String(b.dataset.mode === active));
        });
    }

    function fold(group, closed) {
        group.header.classList.toggle('mc-folded', closed);
        group.fold.setAttribute('aria-expanded', String(!closed));
        group.nodes.forEach(node => node.classList.toggle('mc-folded', closed));
    }

    function reveal(card) {
        const group = groups.get(card);
        if (group?.fold && group.header.classList.contains('mc-folded')) fold(group, false);
    }

    function captureReadingState(root) {
        const ui = captureTaskCardUiState(root);
        ui.folded = new Set(Array.from(root.querySelectorAll('.mc-sheet-head.mc-folded .mc-series-divider'), el => el.dataset.seriesKey));
        // Focus temporarily expands a closed preview. Preserve its original state on exit.
        if (focused && !focused.wasOpen) ui.open.delete(focused.card.dataset.solvedKey);
        return ui;
    }

    function heading(session, title) {
        const header = document.createElement('div');
        header.className = 'mc-sheet-head';
        const key = title?.dataset.seriesKey;
        const group = {header, session, nodes:new Set(), key};
        session.group = group;
        groups.set(header,group);
        if (key) {
            const name = title.textContent;
            const toggle = button(name, () => {
                if (MatcenterNavigator && MatcenterPhone?.enabled() && matcenterSelectedSeries === key &&
                    !document.body.classList.contains('mc-cross-series')) {
                    document.getElementById('mcChooseNumber').click();
                    return;
                }
                if (focused?.group === group) exitFocus();
                fold(group, !header.classList.contains('mc-folded'));
            });
            toggle.setAttribute('aria-expanded','true');
            group.fold = toggle;
            const summary = document.createElement('div');
            summary.className = 'mc-sheet-summary';
            summary.append(title);
            group.progress = document.createElement('output');
            group.progress.setAttribute('aria-label','Решено в серии');
            summary.append(group.progress);
            header.append(summary);
            title.replaceChildren(toggle);
            if (session.uiState.folded?.has(key)) fold(group, true);
        } else {
            header.classList.add('mc-no-series');
        }
        if (!MatcenterNavigator) header.append(createModes(group));
        return header;
    }

    function createModes(group) {
        const header = group?.header;
        const controls = document.createElement('div');
        controls.className = 'mc-sheet-modes';
        controls.setAttribute('role','group');
        controls.setAttribute('aria-label','Вид задач');
        for (const [mode, label] of modes) {
            const b = button(label, () => {
                if (!group) return selectMode(mode);
                if (mode === 'focus') {
                    if (focused?.group === group) return;
                    const first = Array.from(group.nodes).find(node => node.dataset.taskKey);
                    if (first) focusCard(first);
                    return;
                }
                const offset = header.getBoundingClientRect().top;
                const current = focused?.card;
                setMatcenterReadingMode(mode);
                if (current) current.scrollIntoView({block:'center',behavior:'instant'});
                else window.scrollBy({top:header.getBoundingClientRect().top - offset,behavior:'instant'});
            });
            b.dataset.mode = mode;
            b.insertAdjacentHTML('afterbegin',icon(mode));
            b.setAttribute('aria-pressed', String(mode === (matcenterReadingMode ? 'reading' : 'compact')));
            controls.append(b);
        }
        return controls;
    }

    function selectMode(mode) {
        const root = document.getElementById(getContainerIdForFilter());
        const top = MatcenterPhone?.height() || 0;
        const cards = root.querySelectorAll('.task-card[data-task-key]');
        const card = focused?.card || Array.from(cards).find(el=>el.getBoundingClientRect().bottom > top) || cards[0];
        if (mode === 'focus') {
            const chosen = chosenCards.get(root);
            if (chosen && root.contains(chosen) && !chosen.classList.contains('mc-folded')) focusCard(chosen);
            else if (card) focusCard(card);
            return;
        }
        const wasFocused = !!focused;
        const offset = card?.getBoundingClientRect().top;
        setMatcenterReadingMode(mode);
        if (card && (wasFocused || window.scrollY > 0)) {
            window.scrollBy({top:card.getBoundingClientRect().top - (wasFocused ? top : Math.max(top,offset)),behavior:'instant'});
        }
    }

    function updateProgress(root = document) {
        const headers = root.querySelectorAll('.mc-sheet-head:not(.mc-no-series)');
        if (!headers.length) return;
        const totals = new Map();
        for (const task of allTasks) {
            if (!Number.isInteger(task.number)) continue;
            const key = MatcenterWorkspaceModel.seriesKey(task);
            if (!key) continue;
            const total = totals.get(key) || {solved:0,count:0,first:task.number,last:task.number};
            total.first = Math.min(total.first, task.number);
            total.last = Math.max(total.last, task.number);
            total.count++;
            if (personalSolvedUser) total.solved += getPersonalTaskSolvedFraction(task);
            totals.set(key,total);
        }
        for (const header of headers) {
            const group = groups.get(header);
            const total = totals.get(group.key);
            if (!total) continue;
            const {solved,count,first,last} = total;
            group.fold.dataset.range = '№ ' + first + (first === last ? '' : '–' + last);
            const percent = 100 * solved / count;
            const text = personalSolvedUser
                ? formatPersonalSolvedCount(solved) + ' из ' + count + ' · ' + formatPersonalSolvedCount(percent) + '%'
                : count + ' ' + pluralizeTasks(count);
            if (group.progress.textContent !== text) group.progress.textContent = text;
            group.progress.classList.toggle('mc-personal',!!personalSolvedUser);
            header.style.setProperty('--mc-done', percent+'%');
        }
    }

    let actions;
    async function showActions(card, more, task) {
        try {
            actions ??= await import('./79-task-actions.js?v=20261217-2');
            if (authToken && card.isConnected && card.getClientRects().length) actions.showActions(card, more, task);
        } catch (error) {
            showPersonalSolvedNotice('Не удалось открыть меню задачи');
        }
    }

    function paintFocusButton(card, active) {
        const expand = card.querySelector('.mc-focus-open');
        expand.innerHTML = icon(active ? 'shrink' : 'expand');
        expand.title = active ? 'Вернуться к серии' : 'Открыть задачу № ' + card.dataset.number + ' в фокусе';
        expand.setAttribute('aria-label',expand.title);
    }

    // The preview reflows on the first tap, so the second can land on a
    // different text node. Match the card, not the exact element.
    let lastTap;
    function cardSurface(target) {
        if (target.closest('button:not(.task-condition-toggle),a,input,select,textarea,.task-hint,.mc-board,dialog')) return;
        return target.closest('.task-card[data-task-key]:not(.mc-focused)');
    }
    document.addEventListener('mousedown', event => {
        if (event.detail === 2 && cardSurface(event.target)) event.preventDefault();
    });
    document.addEventListener('click', event => {
        const prev = lastTap;
        lastTap = null;
        const card = cardSurface(event.target);
        if (!card || event.defaultPrevented || !event.detail) return;
        const touch = event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents ||
            (!event.pointerType && matchMedia('(pointer:coarse)').matches);
        if (prev?.card === card && (event.detail === 2 || (touch && event.timeStamp - prev.time < 340 &&
            Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < 26))) {
            event.preventDefault();
            focusCard(card);
        } else {
            lastTap = {card,time:event.timeStamp,x:event.clientX,y:event.clientY};
        }
    }, true);

    function decorate(card, task) {
        card.dataset.number = task.number;
        card.addEventListener('click', event => {
            if (event.defaultPrevented || matcenterReadingMode || cardSurface(event.target) !== card) return;
            const open = card.classList.contains('open');
            if (event.target.closest('.task-header') || (!open && window.getSelection()?.isCollapsed)) {
                setMatcenterReadingCard(card, !open);
            }
        });
        const expand = button('', () => {
            if (focused?.card === card) {
                exitFocus();
                card.scrollIntoView({block:'center',behavior:'instant'});
            }
            else focusCard(card);
        });
        expand.className = 'mc-focus-open';
        const more = button('', () => showActions(card,more,task));
        more.className = 'mc-task-more';
        more.setAttribute('aria-label','Действия с задачей № ' + task.number);
        more.setAttribute('aria-haspopup','dialog');
        more.setAttribute('aria-controls','mcTaskPanel');
        more.title = card.querySelector('.mc-task-hint-toggle') ? 'Действия · Есть подсказка' : 'Действия';
        more.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
        card.querySelector('.mc-task-tools').append(expand,more);
        paintFocusButton(card,false);
        const tag = isAdmin ? button('', event => {
            event.stopPropagation();
            showStatusDropdown(tag, task, 'subject');
        }) : document.createElement('abbr');
        tag.className = 'mc-subject';
        if (isAdmin) {
            tag.setAttribute('aria-haspopup', 'menu');
            tag.setAttribute('aria-expanded', 'false');
        }
        card.querySelector('.task-number-wrap').append(tag);
        paintSubject(card, task);
    }

    function paintSubject(card, task) {
        const tag = card.querySelector('.mc-subject');
        if (!tag) return;
        const code = MatcenterWorkspaceModel.subject(task);
        const name = MatcenterWorkspaceModel.subjects[code];
        tag.textContent = code;
        tag.title = name;
        if (tag.matches('button')) {
            tag.title = 'Изменить тип задачи ' + task.numberText + ' · ' + name;
            tag.setAttribute('aria-busy', String(matcenterSubjectWrites.has(MatcenterWorkspaceModel.identity(task))));
        }
        tag.setAttribute('aria-label', tag.title);
    }

    // Only typeset previews near the viewport. The same KaTeX nodes become
    // the full condition on expansion, so even long formulas appear only once.
    function typeset(card) {
        const el = card.querySelector('.task-description');
        if (!el || el.dataset.typeset) return;
        if (!renderLatexInElement(el)) {
            // The async math loader can finish after the first visible frame.
            if (el.dataset.latexPending && !el.dataset.waitingForMath) {
                el.dataset.waitingForMath = 'true';
                const observer = new MutationObserver(() => {
                    if (el.dataset.latexPending) return;
                    observer.disconnect();
                    delete el.dataset.waitingForMath;
                    if (el.dataset.latexRendered) typeset(card);
                });
                observer.observe(el,{attributes:true,attributeFilter:['data-latex-pending']});
            }
            return;
        }
        el.dataset.typeset = 'true';
        MatcenterNavigator?.highlightSoon();
        const inner = el.querySelector('.task-description-inner');
        const parts = new Set(Array.from(card.querySelectorAll('.mc-task-part'),b=>b.dataset.part));
        if (parts.size) {
            for (const text of [...inner.childNodes]) {
                if (text.nodeType !== Node.TEXT_NODE) continue;
                let start = 0;
                const out = document.createDocumentFragment();
                for (const match of text.data.matchAll(/(?:^|\s)([а-яёa-z0-9]{1,8})\)(?=\s)/gi)) {
                    if (!parts.has(match[1])) continue;
                    const offset = match.index + match[0].length - match[1].length - 1;
                    out.append(text.data.slice(start,offset));
                    const mark = document.createElement('span');
                    mark.className = 'mc-part-start';
                    mark.textContent = match[1]+')';
                    out.append(mark);
                    start = offset + mark.textContent.length;
                }
                if (start) { out.append(text.data.slice(start)); text.replaceWith(out); }
            }
        }
        for (const formula of inner.querySelectorAll(':scope > span > .katex')) {
            const tex = formula.querySelector('annotation')?.textContent || '';
            if (tex.length >= 52 && /\\(?:d?frac|sum|int|prod)\b/.test(tex)) {
                const wrap = formula.parentElement;
                wrap.classList.add('mc-long-formula');
                const after = wrap.nextSibling;
                if (after?.nodeType === Node.TEXT_NODE && /^[.,;:!?]/.test(after.data)) {
                    wrap.append(after.data[0]);
                    after.deleteData(0,1);
                }
            }
        }
    }

    function observe(session, node) {
        if (!node.dataset.taskKey || node.querySelector('.task-description')?.dataset.typeset) return;
        if (typeof IntersectionObserver !== 'function') { typeset(node); return; }
        if (!session.previewObserver) {
            session.previewObserver = new IntersectionObserver(entries => {
                if (session.cancelled) return;
                for (const entry of entries) if (entry.isIntersecting) {
                    session.previewObserver.unobserve(entry.target);
                    typeset(entry.target);
                }
            },{rootMargin:'450px 0px'});
        }
        session.previewObserver.observe(node);
    }

    function attach(session, node) {
        const group = session.group;
        group.nodes.add(node);
        groups.set(node,group);
        if (group.header.classList.contains('mc-folded')) node.classList.add('mc-folded');
        observe(session,node);
    }

    function exitFocus() {
        if (!focused) return;
        MatcenterNavigator?.closeBoard();
        MatcenterNavigator?.schedule();
        const {group,card,nav,wasOpen} = focused;
        focused = null;
        group.session.container.classList.remove('mc-focusing');
        group.header.classList.remove('mc-focused');
        card.classList.remove('mc-focused');
        paintFocusButton(card,false);
        nav.remove();
        if (!wasOpen) setMatcenterReadingCard(card,false);
        syncModes();
    }

    function focusCard(card) {
        const group = groups.get(card);
        if (!group) return;
        const {session,header} = group;
        const tasks = session.tasks.filter(task=>Number.isInteger(task.number));
        const index = tasks.findIndex(t=>MatcenterWorkspaceModel.identity(t) === card.dataset.taskKey);
        if (index < 0) return;
        closeMatcenterStatusMenu();
        exitFocus();
        reveal(card);
        const nav = document.createElement('nav');
        nav.className = 'mc-focus-pages';
        nav.setAttribute('aria-label','Перейти к задаче');
        focused = {card,group,nav,tasks,index,wasOpen:card.classList.contains('open')};
        chosenCards.set(session.container,card);
        MatcenterNavigator?.schedule();
        header.classList.add('mc-focused');
        card.classList.add('mc-focused');
        paintFocusButton(card,true);
        session.container.classList.add('mc-focusing');
        setMatcenterReadingCard(card,true);
        const add = (i, label, name) => {
            const b = button(label, () => {
                if (i !== index) goTo(session, tasks[i]);
            });
            b.disabled = !tasks[i];
            b.setAttribute('aria-label', name);
            if (tasks[i] && label===String(tasks[i].number)) MatcenterNavigator?.numberPreview(b,tasks[i]);
            if (i === index) b.setAttribute('aria-current','page');
            nav.append(b);
        };
        add(index-1,'‹','Предыдущая задача');
        const start = Math.max(0,Math.min(index-2,tasks.length-5));
        for (let i=start;i<Math.min(tasks.length,start+5);i++) {
            const task = tasks[i];
            add(i,String(task.number),[MatcenterWorkspaceModel.series(task)?.title, 'Задача '+task.number].filter(Boolean).join(' · '));
        }
        add(index+1,'›','Следующая задача');
        header.append(nav);
        syncModes();
        header.scrollIntoView({block:'start',behavior:'instant'});
        nav.querySelector('[aria-current]').focus({preventScroll:true});
        MatcenterNavigator?.openBoard(card,tasks[index]);
    }

    function goTo(session, task) {
        if (!task || session.cancelled) return;
        const index = session.tasks.indexOf(task);
        while (index >= session.nextIndex && !session.cancelled && matcenterRenderSessions.get(session.container) === session) {
            renderNextMatcenterBatch(session);
        }
        const key = MatcenterWorkspaceModel.identity(task);
        const card = Array.from(session.container.querySelectorAll('.task-card')).find(c=>c.dataset.taskKey===key);
        if (card) focusCard(card);
    }

    function removed(session, card, index) {
        actions?.closeActions(card);
        groups.get(card)?.nodes.delete(card);
        session.previewObserver?.unobserve(card);
        if (focused?.group.session === session) {
            const next = session.tasks[index] || session.tasks[index-1];
            if (card === focused.card) { exitFocus(); goTo(session,next); }
            else focusCard(focused.card);
        }
    }

    function clean(session) {
        actions?.closeActions(session.container);
        lastTap = null;
        chosenCards.delete(session.container);
        session.previewObserver?.disconnect();
        if (focused?.group.session === session) exitFocus();
    }
    document.addEventListener('keydown', e => {
        if (!focused || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
            e.target.closest('input, textarea, select, [contenteditable]') ||
            document.querySelector('.status-dropdown, dialog[open], .hint-modal.active, .auth-modal.active')) return;
        if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest('#sidebar, #mcPhone, .mc-toolbar')) {
            e.preventDefault();
            const {group,tasks,index} = focused;
            goTo(group.session,tasks[index + (e.key === 'ArrowRight' ? 1 : -1)]);
        }
        if (e.key === 'Escape') {
            const {card} = focused;
            exitFocus();
            card.querySelector('.mc-focus-open').focus();
        }
    });
    let swipe;
    document.addEventListener('touchstart', event => {
        swipe = null;
        if (!focused || event.touches.length !== 1 || !focused.card.contains(event.target) ||
            event.target.closest('button,a,input,select,.mc-long-formula,.katex-display,.task-hint,.mc-board')) return;
        const area = event.target.closest('.task-description-inner');
        if (area && area.scrollWidth > area.clientWidth + 1) return;
        const {clientX:x,clientY:y} = event.touches[0];
        if (x > 24 && x < window.innerWidth - 24) swipe = {x,y,focused};
    }, {passive:true});
    document.addEventListener('touchend', event => {
        if (!swipe || focused !== swipe.focused || !window.getSelection()?.isCollapsed) return;
        const dx = event.changedTouches[0].clientX - swipe.x;
        const dy = event.changedTouches[0].clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) >= 70 && Math.abs(dx) > 2.5 * Math.abs(dy)) {
            goTo(focused.group.session,focused.tasks[focused.index + (dx < 0 ? 1 : -1)]);
        }
    }, {passive:true});
    return {heading,decorate,closeActions:() => actions?.closeActions(),paintSubject,typeset,attach,removed,clean,syncModes,focusCard,exitFocus,updateProgress,reveal,goTo,createModes,selectMode,captureReadingState};
})();
