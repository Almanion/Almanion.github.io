// Mobile presentation shares the existing cards, status queue and progress keys.
// Focus is temporary. It does not change the route or replace the saved view.
const MatcenterMobile = (() => {
    const phone = matchMedia('(max-width: 768px)');
    const enabled = () => phone.matches;
    const groups = new WeakMap();
    let focused = null;
    const modes = [['reading','Чтение'], ['compact','Список'], ['focus','Фокус']];

    function button(label, action) {
        const node = document.createElement('button');
        node.type = 'button';
        node.textContent = label;
        node.addEventListener('click', action);
        return node;
    }

    function syncModes() {
        const mode = matcenterReadingMode ? 'reading' : 'compact';
        document.querySelectorAll('.mc-sheet-modes button').forEach(b => {
            const active = b.closest('.mc-focused') ? 'focus' : mode;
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
            // Keep the heading text identical in both presentations.
            function setTitle() { title.replaceChildren(enabled() ? toggle : name); }
            setTitle();
            group.setTitle = setTitle;
        } else {
            header.classList.add('mc-no-series');
        }
        const controls = document.createElement('div');
        controls.className = 'mc-sheet-modes';
        controls.setAttribute('role','group');
        controls.setAttribute('aria-label','Вид задач');
        for (const [mode, label] of modes) {
            const b = button(label, () => {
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
            b.setAttribute('aria-pressed', String(mode === (matcenterReadingMode ? 'reading' : 'compact')));
            controls.append(b);
        }
        header.append(controls);
        return header;
    }

    function updateProgress(root = document) {
        if (!enabled()) return;
        const headers = root.querySelectorAll('.mc-sheet-head:not(.mc-no-series)');
        if (!headers.length) return;
        const totals = new Map();
        for (const task of allTasks) {
            if (!Number.isInteger(task.number)) continue;
            const key = MatcenterWorkspaceModel.seriesKey(task);
            if (!key) continue;
            const total = totals.get(key) || {solved:0,count:0};
            total.count++;
            if (personalSolvedUser) total.solved += getPersonalTaskSolvedFraction(task);
            totals.set(key,total);
        }
        for (const header of headers) {
            const group = groups.get(header);
            const total = totals.get(group.key);
            if (!total) continue;
            const {solved,count} = total;
            const percent = 100 * solved / count;
            const text = personalSolvedUser
                ? formatPersonalSolvedCount(solved) + ' из ' + count + ' · ' + formatPersonalSolvedCount(percent) + '%'
                : count + ' ' + pluralizeTasks(count);
            if (group.progress.textContent !== text) group.progress.textContent = text;
            header.style.setProperty('--mc-done', percent+'%');
        }
    }

    function decorate(card, task) {
        card.dataset.number = task.number;
        const label = card.querySelector('.task-number-label');
        const open = button('', () => {
            if (focused?.card === card) {
                exitFocus();
                card.scrollIntoView({block:'center',behavior:'instant'});
            }
            else focusCard(card);
        });
        open.className = 'mc-number-focus';
        open.setAttribute('aria-label','Открыть задачу № ' + task.number + ' в фокусе');
        label.after(open);
        const code = MatcenterWorkspaceModel.subject(task);
        const tag = document.createElement('abbr');
        tag.title = MatcenterWorkspaceModel.subjects[code];
        tag.className = 'mc-subject';
        tag.setAttribute('aria-label',tag.title);
        tag.textContent = code;
        card.querySelector('.task-number-wrap').append(tag);
    }

    // Only typeset previews near the viewport. The same KaTeX nodes become
    // the full condition on expansion, so even long formulas appear only once.
    function typeset(card) {
        const el = card.querySelector('.task-description');
        if (!el || !renderLatexInElement(el) || el.dataset.mobile) return;
        el.dataset.mobile = 'true';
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
            if (tex.length >= 42 && /\\(?:d?frac|sum|int|prod)\b/.test(tex)) {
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
        if (!enabled() || !node.dataset.taskKey) return;
        if (typeof IntersectionObserver !== 'function') { typeset(node); return; }
        if (!session.previewObserver) {
            session.previewObserver = new IntersectionObserver(entries => {
                if (session.cancelled || !enabled()) return;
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
        const {group,card,nav,wasOpen} = focused;
        focused = null;
        group.session.container.classList.remove('mc-focusing');
        group.header.classList.remove('mc-focused');
        card.classList.remove('mc-focused');
        card.querySelector('.mc-number-focus').setAttribute('aria-label','Открыть задачу № ' + card.dataset.number + ' в фокусе');
        nav.remove();
        if (!wasOpen) setMatcenterReadingCard(card,false);
        syncModes();
    }

    function focusCard(card) {
        const group = groups.get(card);
        if (!group || !enabled()) return;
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
        focused = {card,group,nav,wasOpen:card.classList.contains('open')};
        header.classList.add('mc-focused');
        card.classList.add('mc-focused');
        card.querySelector('.mc-number-focus').setAttribute('aria-label','Вернуться к серии');
        session.container.classList.add('mc-focusing');
        typeset(card);
        setMatcenterReadingCard(card,true);
        const add = (i, label, name) => {
            const b = button(label, () => {
                if (i !== index) goTo(session, tasks[i]);
            });
            b.disabled = !tasks[i];
            b.setAttribute('aria-label', name);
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
        groups.get(card)?.nodes.delete(card);
        session.previewObserver?.unobserve(card);
        if (focused?.group.session === session) {
            const next = session.tasks[index] || session.tasks[index-1];
            if (card === focused.card) { exitFocus(); goTo(session,next); }
            else focusCard(focused.card);
        }
    }

    function clean(session) {
        session.previewObserver?.disconnect();
        if (focused?.group.session === session) exitFocus();
    }
    phone.addEventListener('change', () => {
        if (!enabled()) exitFocus();
        document.querySelectorAll('.mc-sheet-head').forEach(header => {
            const group = groups.get(header);
            group.setTitle?.();
            if (enabled()) group.nodes.forEach(node=>observe(group.session,node));
            else group.session.previewObserver?.disconnect();
        });
        updateProgress();
    });
    document.addEventListener('keydown', e => {
        if (!focused || e.defaultPrevented || document.querySelector('.status-dropdown, dialog[open]')) return;
        if (e.key === 'Escape') {
            const {card} = focused;
            exitFocus();
            card.querySelector('.mc-number-focus').focus();
        }
    });
    return {enabled,heading,decorate,attach,removed,clean,syncModes,exitFocus,updateProgress,reveal};
})();
