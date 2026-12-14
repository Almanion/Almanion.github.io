/* Navigation state only. This module never grants access or changes task content. */
let matcenterSelectedSeries = '';
let matcenterReadingMode = false;
let matcenterWorkspaceReady = false;
let matcenterRouteRestoring = false;
let matcenterPendingPlace = null;
let matcenterPlaceFrame = 0;
let matcenterWorkspaceDataSettled = false;
const MATCENTER_PLACE_KEY = 'matcenter_reading_place_v1';
let MatcenterPhone = null;
let MatcenterNavigator = null;

// Keep the standard controls usable if either enhancement is unavailable.
async function initMatcenterNavigator() {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = 'styles/matcenter-navigator.css?v=20261214-12';
    const ready = new Promise((resolve, reject) => {
        style.onload = resolve;
        style.onerror = reject;
    });
    document.head.append(style);
    try {
        const [module] = await Promise.all([import('./68-navigator.js?v=20261214-13'), ready]);
        MatcenterNavigator = module.default;
        MatcenterNavigator.init();
    } catch (error) {
        style.remove();
        console.warn('Не загрузилась навигация Матцентра', error);
    }
}

// Keep the full workspace usable until both phone assets have loaded.
// On a wide screen neither asset is requested, even in a signed-in session.
function initPhoneLayout() {
    const phone = matchMedia('(max-width: 768px)');
    async function load() {
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = 'styles/matcenter-phone.css?v=20261214-13';
        style.media = 'not all';
        const ready = new Promise((resolve, reject) => {
            style.onload = resolve;
            style.onerror = reject;
        });
        document.head.append(style);
        try {
            const [module] = await Promise.all([import('./67-phone.js?v=20261214-13'), ready]);
            MatcenterPhone = module.default;
            MatcenterPhone.init();
            style.media = 'screen and ' + phone.media;
        } catch (error) {
            style.remove();
            console.warn('Не загрузилась мобильная панель Матцентра', error);
        }
    }
    if (phone.matches) load();
    else phone.addEventListener('change', load, {once:true});
}

function getSelectedMatcenterSeries() {
    return MatcenterWorkspaceModel.seriesList(allTasks, currentGrade).find(s => s.key === matcenterSelectedSeries) || null;
}

function resetMatcenterWorkspaceSelection() {
    matcenterSelectedSeries = '';
    if (!matcenterRouteRestoring) matcenterPendingPlace = null;
}

function syncMatcenterWorkspace() {
    const select = document.getElementById('mcSeriesSelect');
    if (!select) return;
    const series = MatcenterWorkspaceModel.seriesList(allTasks, currentGrade);
    const printable = authToken && getTasksForCurrentGrade().some(task => Number.isInteger(task.number));
    document.getElementById('mcSeriesRow').hidden = !series.length;
    document.getElementById('mcPrintButton').disabled = !printable;
    const options = [{ key: '', label: 'Все задачи' }].concat(series.map(s => ({
        key: s.key, label: [s.title, s.date ? s.date.split('-').reverse().join('.') : ''].filter(Boolean).join(' · '),
        detail: matcenterSeriesRange(s)
    })));
    const signature = JSON.stringify(options);
    if (select.dataset.options !== signature) {
        select.replaceChildren(...options.map(item => {
            const option = new Option(item.label, item.key);
            if (item.detail) option.dataset.detail = item.detail;
            return option;
        }));
        select.dataset.options = signature;
    }
    select.value = matcenterSelectedSeries;
    const selected = getSelectedMatcenterSeries();
    document.body.classList.toggle('mc-one-series', !!selected);
    const summary = document.getElementById('mcSeriesSummary');
    summary.textContent = selected ? `${selected.tasks.length} ${pluralizeTasks(selected.tasks.length)}` : '';
    MatcenterPhone?.sync(selected);
    MatcenterNavigator?.sync();
    updateAllTasksTitleForFilter();
}

function matcenterSeriesRange(series) {
    const numbers = series.tasks.map(task => task.number).filter(Number.isInteger);
    const first = Math.min(...numbers), last = Math.max(...numbers);
    return numbers.length ? '№ ' + first + (first === last ? '' : '–' + last) : '';
}

function setMatcenterReadingCard(card, open) {
    card.classList.toggle('open', open);
    const toggle = card.querySelector('.task-condition-toggle');
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Скрыть условие' : 'Показать условие';
    }
    if (open) MatcenterSheets.typeset(card);
}

function setMatcenterReadingMode(value) {
    MatcenterSheets.exitFocus();
    matcenterReadingMode = value === 'reading';
    document.body.classList.toggle('mc-reading', matcenterReadingMode);
    document.querySelectorAll('[data-mc-view]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.mcView === (matcenterReadingMode ? 'reading' : 'compact')));
    });
    safeSet('matcenter_view', matcenterReadingMode ? 'reading' : 'compact');
    document.querySelectorAll('.task-card[data-task-key]').forEach(card => setMatcenterReadingCard(card, matcenterReadingMode));
    MatcenterSheets.syncModes();
    rememberMatcenterRoute(false);
}

function matcenterTaskUrl(task) {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('grade', task.grade);
    url.searchParams.set('task', MatcenterWorkspaceModel.identity(task));
    url.searchParams.set('view', 'reading');
    return url.href;
}

function decorateMatcenterTaskCard(card, task) {
    card.dataset.taskKey = MatcenterWorkspaceModel.identity(task);
    card.tabIndex = -1;
    const series = MatcenterWorkspaceModel.series(task);
    if (series) card.classList.add('mc-has-series');
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'mc-task-link';
    link.title = 'Скопировать ссылку на задачу';
    link.setAttribute('aria-label', `Скопировать ссылку на задачу ${task.numberText || task.number}`);
    link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m10 13 4-4m-6 6-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4 2 2-2a4 4 0 0 0-6-6l-2 2" transform="translate(3 2)"/></svg>';
    link.addEventListener('click', async () => {
        const ok = await copySolvedShareText(matcenterTaskUrl(task));
        showPersonalSolvedNotice(ok ? 'Ссылка скопирована' : 'Не удалось скопировать ссылку');
    });
    card.querySelector('.mc-task-actions').append(link);
    MatcenterSheets.decorate(card, task);
    MatcenterNavigator?.decorate(card);
    MatcenterPhone?.decorate(card);
    if (matcenterReadingMode) setMatcenterReadingCard(card, true);
}

function matcenterRouteState() {
    return { grade: currentGrade, filter: currentFilter, series: matcenterSelectedSeries,
        view: matcenterReadingMode ? 'reading' : 'compact', q: document.getElementById('searchInput').value.trim(),
        scope: document.getElementById('mcSearchScope').value, status: document.getElementById('statusFilter').value,
        subject: document.getElementById('mcSubject').value };
}

function rememberMatcenterRoute(push = true, keepPlace = false) {
    if (!matcenterWorkspaceReady || matcenterRouteRestoring) return;
    if (!keepPlace) matcenterPendingPlace = null;
    const url = new URL(location.href);
    url.hash = '';
    url.search = '';
    Object.entries(matcenterRouteState()).forEach(([key, value]) => { if (value) url.searchParams.set(key, value); });
    if (url.href !== location.href) {
        try { history[push ? 'pushState' : 'replaceState'](null, '', url); } catch (_) { /* file:// or private mode */ }
    }
}

function restoreMatcenterRoute(state, place, restoreUi) {
    clearTimeout(matcenterQueryTimer);
    cancelAnimationFrame(matcenterPlaceFrame);
    matcenterPlaceFrame = 0;
    matcenterRouteRestoring = true;
    try {
        const grade = GRADE_SECTIONS.some(g => g.id === state.grade) ? state.grade : currentGrade;
        setCurrentGrade(grade);
        matcenterSelectedSeries = typeof state.series === 'string' ? state.series.slice(0, 300) : '';
        setMatcenterReadingMode(state.view || safeGet('matcenter_view') || 'reading');
        document.getElementById('mcSubject').value = Object.hasOwn(MatcenterWorkspaceModel.subjects, state.subject) ? state.subject : '';
        document.getElementById('searchInput').value = typeof state.q === 'string' ? state.q.slice(0, 200) : '';
        document.getElementById('mcSearchScope').value = ['archive','series'].includes(state.scope) ? state.scope : 'section';
        rebuildStatusFilters(currentGrade);
        const status = document.getElementById('statusFilter');
        status.value = state.status || '';
        status.classList.toggle('has-filter', !!status.value);
        searchStatusFilter = isSummerGrade(currentGrade) ? 'all' : status.value || 'all';
        currentFilter = isAllowedFilter(state.filter || '') ? state.filter : 'all-tasks';
        showTaskView(currentFilter);
        syncFilterUI();
        matcenterPendingPlace = place || (state.task ? { task: String(state.task).slice(0, 1400), offset: 80, explicit: true } : null);
        refreshCurrentView(restoreUi);
        updateStatistics(getTasksForCurrentGrade());
    } finally { matcenterRouteRestoring = false; }
}

function restoreMatcenterReadingPlace(container) {
    if (!matcenterPendingPlace || matcenterPlaceFrame || !container || container.id !== getContainerIdForFilter() || !allTasks.length) return;
    const pending = matcenterPendingPlace;
    const session = matcenterRenderSessions.get(container);
    if (!session) return;
    const index = session.tasks.findIndex(t => MatcenterWorkspaceModel.identity(t) === pending.task);
    if (index < 0) {
        // A cached snapshot may predate the linked task. Wait for the live load.
        if (!matcenterWorkspaceDataSettled) return;
        matcenterPendingPlace = null;
        if (pending.explicit) showPersonalSolvedNotice('Задача по ссылке не найдена в доступном архиве');
        return;
    }
    matcenterPlaceFrame = requestAnimationFrame(() => {
        matcenterPlaceFrame = 0;
        if (matcenterPendingPlace !== pending || session.cancelled) return;
        if (session.nextIndex <= index) { renderNextMatcenterBatch(session); return; }
        const card = Array.from(container.querySelectorAll('.task-card[data-task-key]')).find(c => c.dataset.taskKey === pending.task);
        if (!card) return;
        MatcenterSheets.reveal(card);
        if (!pending.focused && (pending.explicit || pending.open || matcenterReadingMode)) setMatcenterReadingCard(card, true);
        requestAnimationFrame(() => {
            if (matcenterPendingPlace !== pending || session.cancelled) return;
            const offset = pending.explicit ? Math.max(80, MatcenterPhone?.height() || 0) : Number(pending.offset) || 0;
            if (pending.focused) MatcenterSheets.focusCard(card);
            window.scrollTo({ top: Math.max(0, window.scrollY + card.getBoundingClientRect().top - offset), behavior: 'instant' });
            if (pending.short !== undefined) MatcenterPhone?.restoreHeader(pending.short);
            if (pending.explicit) {
                card.focus({ preventScroll: true });
                MatcenterNavigator?.schedule();
            }
            matcenterPendingPlace = null;
        });
    });
}

function currentMatcenterReadingPlace() {
    const container = document.getElementById(getContainerIdForFilter());
    const top = Math.max(80, MatcenterPhone?.height() || 0);
    const card = container && Array.from(container.querySelectorAll('.task-card[data-task-key]')).find(c => c.getBoundingClientRect().bottom > top);
    return card ? {
        task: card.dataset.taskKey, offset: card.getBoundingClientRect().top, open: card.classList.contains('open')
    } : null;
}

function preserveMatcenterReadingPlaceForRefresh() {
    if (!matcenterPendingPlace && window.scrollY > 0) matcenterPendingPlace = currentMatcenterReadingPlace();
}

function saveMatcenterReadingPlace() {
    if (matcenterPendingPlace || !authToken || !matcenterWorkspaceReady) return;
    const place = currentMatcenterReadingPlace();
    if (place) safeSet(MATCENTER_PLACE_KEY, JSON.stringify({ state: matcenterRouteState(), place }));
}

function initMatcenterWorkspace() {
    matcenterWorkspaceReady = true;
    initMatcenterNavigator();
    initPhoneLayout();
    const subjects = document.getElementById('mcSubject');
    for (const [code, name] of Object.entries(MatcenterWorkspaceModel.subjects)) {
        subjects.add(new Option(code + ' · ' + name, code));
    }
    subjects.addEventListener('change', () => { rememberMatcenterRoute(false); refreshCurrentView(); });
    const printButton = document.getElementById('mcPrintButton');
    async function openSeriesPrint() {
        if (printButton.disabled || window.MatcenterSeriesPrint?.isOpen()) return;
        try {
            await MatcenterRuntime.ensure('print');
            if (printButton.disabled) return;
            closeMobileMenu();
            await window.MatcenterSeriesPrint.open();
        } catch (_) {
            showPersonalSolvedNotice('Не удалось открыть печать. Попробуйте снова.');
        }
    }
    printButton.addEventListener('click', openSeriesPrint);
    document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'KeyP'
            && authToken && !printButton.disabled) {
            event.preventDefault();
            openSeriesPrint();
        }
    });
    const filterToggle = document.getElementById('mcFilterToggle');
    filterToggle?.addEventListener('click', () => {
        if (MatcenterPhone?.enabled()) MatcenterPhone.openFilters();
        else filterToggle.setAttribute('aria-expanded', String(filterToggle.getAttribute('aria-expanded') !== 'true'));
    });
    document.querySelectorAll('[data-mc-view]').forEach(button => button.addEventListener('click', () => {
        setMatcenterReadingMode(button.dataset.mcView);
        closeMobileMenu();
    }));
    document.getElementById('mcSearchScope').addEventListener('change', () => { rememberMatcenterRoute(false); runSearch(); });
    document.getElementById('mcSeriesSelect').addEventListener('change', event => {
        matcenterSelectedSeries = event.target.value;
        setCurrentFilter('all-tasks', {scrollTop: MatcenterPhone?.enabled()});
        updateStatistics(getTasksForCurrentGrade());
    });
    const state = Object.fromEntries(new URLSearchParams(location.search));
    let saved = null;
    try { saved = JSON.parse(safeGet(MATCENTER_PLACE_KEY) || 'null'); } catch (_) {}
    const hasRoute = ['grade', 'filter', 'task', 'q', 'series', 'view', 'subject', 'status', 'scope'].some(key => key in state);
    // Explicit links take precedence; a plain return restores the last reading position.
    const sameRoute = saved?.state && ['grade', 'filter', 'series', 'view', 'q', 'scope', 'status','subject']
        .every(key => (saved.state[key] || '') === (state[key] || ''));
    const restoreSaved = !state.task && ((!hasRoute && saved?.state?.grade === currentGrade) || sameRoute);
    restoreMatcenterRoute(restoreSaved ? saved.state : hasRoute ? state : { grade: currentGrade, filter: currentFilter }, restoreSaved ? saved.place : null);
    window.addEventListener('popstate', () => restoreMatcenterRoute(Object.fromEntries(new URLSearchParams(location.search))));
    let timer;
    window.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(saveMatcenterReadingPlace, 250); }, { passive: true });
    window.addEventListener('pagehide', saveMatcenterReadingPlace);
}
