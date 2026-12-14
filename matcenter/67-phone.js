/* Move the live controls so values, counters, listeners and URLs survive resizing. */
const MatcenterPhone = (() => {
    const phone = matchMedia('(max-width: 768px)');
    const byId = id => document.getElementById(id);
    const bar = byId('mcPhone');
    const path = byId('mcPhonePath');
    const grade = byId('mcPhoneGrade');
    const series = byId('mcSeriesRow');
    const input = byId('searchInput');
    const searchButton = byId('mcOpenSearch');
    const toggle = byId('mcFilterToggle');
    const filters = byId('mcFiltersPanel');
    const view = byId('mcViewPanel');
    const chips = byId('mcActiveFilters');
    const enabled = () => phone.matches;
    const height = () => enabled() ? bar.getBoundingClientRect().height : 0;
    const slots = new Map();
    const container = () => byId(getContainerIdForFilter());
    const numeric = /^(?:№\s*|#\s*|задача\s+)?\d+$/;

    function move(control, parent, before = null) {
        const slot = document.createComment('desktop');
        control.before(slot);
        slots.set(control, slot);
        parent.insertBefore(control, before);
    }

    function layout() {
        toggle.setAttribute('aria-expanded', 'false');
        bar.hidden = !enabled();
        const total = byId('totalTasks').parentElement.firstChild;
        if (enabled()) {
            move(byId('menuToggle'), path, path.firstChild);
            move(series, path);
            move(input.parentElement, searchButton.parentElement, searchButton);
            move(byId('mcFilterOptions'), filters, byId('mcResetFilters'));
            move(toggle, byId('mcPhoneView').parentElement, byId('mcPhoneView'));
            for (const id of ['currentSeries','postponedTasks','unsolvedTasks']) {
                move(byId(id).parentElement, filters.querySelector('.mc-phone-secondary'));
            }
            move(byId('statsContainer'), toggle.parentElement, toggle);
            total.data = 'Все ';
            toggle.setAttribute('aria-controls', filters.id);
            toggle.setAttribute('aria-haspopup','dialog');
            sync(getSelectedMatcenterSeries());
            MatcenterSheets.syncModes();
        } else {
            filters.close();
            view.close();
            for (const [control, slot] of slots) slot.replaceWith(control);
            slots.clear();
            series.querySelector('label').textContent = 'Серия';
            total.data = 'Все задачи ';
            toggle.setAttribute('aria-controls', 'mcFilterOptions');
            toggle.removeAttribute('aria-haspopup');
            toggle.classList.remove('mc-filtered');
            scheduleMatcenterGradeVisibility();
        }
        if (!byId('mcResultSummary').hidden && allTasks.length) runSearch();
    }

    function search(active) {
        bar.classList.toggle('mc-searching', active);
        searchButton.setAttribute('aria-expanded', String(active));
        bar.classList.remove('mc-short');
    }

    function openSearch() {
        search(true);
        input.focus({preventScroll:true});
        input.select();
    }

    function closeSearch() {
        if (input.value) {
            input.value = '';
            byId('searchClearBtn').classList.remove('visible');
            rememberMatcenterRoute(false);
            refreshCurrentView();
        }
        search(false);
        searchButton.focus({preventScroll:true});
    }

    function sync(selected) {
        if (!enabled()) return;
        grade.value = currentGrade;
        byId('mcGradeLabel').textContent = grade.selectedOptions[0]?.textContent || getGradeTitle(currentGrade);
        series.querySelector('label').textContent = selected?.title.replace(/^(Добавка №\s*\d+)\..*$/, '$1') || 'Все серии';
        search(!!input.value || document.activeElement === input);
        syncFilters();
    }

    function syncFilters() {
        if (!enabled()) return;
        const active = [];
        function chip(label, remove) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.setAttribute('aria-label', 'Убрать фильтр «' + label + '»');
            button.addEventListener('click', () => {
                remove();
                toggle.focus({preventScroll:true});
                window.scrollTo({top:0, behavior:'instant'});
            });
            active.push(button);
        }
        if (!isSummerGrade(currentGrade)) {
            const category = filters.querySelector('.stat-card.active');
            if (category) chip(category.firstChild.textContent.trim(), () => setCurrentFilter('all-tasks'));
        }
        for (const [id, reset] of [['statusFilter',''], ['mcSubject',''], ['mcSearchScope','section']]) {
            const select = byId(id);
            if (!select.value || select.value === reset) continue;
            chip(select.selectedOptions[0].textContent, () => {
                select.value = reset;
                select.dispatchEvent(new Event('change', {bubbles:true}));
            });
        }
        chips.replaceChildren(...active);
        toggle.classList.toggle('mc-filtered', active.length > 0);
    }

    function openFilters() {
        toggle.setAttribute('aria-expanded', 'true');
        filters.showModal();
    }

    function syncMode(mode) {
        if (!enabled()) return;
        byId('mcPhoneView').dataset.mode = mode;
        for (const button of view.querySelectorAll('[data-mode]')) {
            button.setAttribute('aria-pressed', String(mode === button.dataset.mode));
        }
    }

    function chooseMode(mode) {
        view.close();
        const top = height();
        const cards = container().querySelectorAll('.task-card[data-task-key]');
        const card = Array.from(cards).find(el => el.getBoundingClientRect().bottom > top)
            || container().querySelector('.task-card:not(.mc-folded)');
        if (mode === 'focus') {
            if (card) MatcenterSheets.focusCard(card);
            return;
        }
        const wasFocused = card?.classList.contains('mc-focused');
        const offset = card?.getBoundingClientRect().top;
        setMatcenterReadingMode(mode);
        if (card && (wasFocused || window.scrollY > 0)) {
            window.scrollBy({top:card.getBoundingClientRect().top - (wasFocused ? top : Math.max(top,offset)), behavior:'instant'});
        }
    }

    // Only jump when the number identifies a single matching task.
    function suggest(root, term) {
        if (!enabled() || !matcenterSelectedSeries || !numeric.test(term)) return;
        const status = byId('statusFilter').value;
        const subject = byId('mcSubject').value;
        const matches = getTasksForCurrentFilter({allSeries:true}).filter(task =>
            MatcenterWorkspaceModel.matches(task,term) && MatcenterWorkspaceModel.seriesKey(task) !== matcenterSelectedSeries &&
            (!status || task.status === status) && (!subject || MatcenterWorkspaceModel.subject(task) === subject));
        if (matches.length !== 1) return;
        const task = matches[0];
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'mc-number-jump';
        const title = document.createElement('strong');
        title.textContent = (MatcenterWorkspaceModel.series(task)?.title || getGradeTitle(currentGrade)) + ' · № ' + task.number;
        const preview = document.createElement('span');
        preview.textContent = task.description;
        jump.append('В другой серии', title, preview);
        jump.addEventListener('click', () => goTo(task));
        root.replaceChildren(jump);
        renderLatexInElement(preview);
    }

    function goTo(task) {
        input.blur();
        byId('searchClearBtn').classList.remove('visible');
        restoreMatcenterRoute({grade:task.grade,series:MatcenterWorkspaceModel.seriesKey(task),view:matcenterRouteState().view});
        rememberMatcenterRoute();
        matcenterPendingPlace = {task:MatcenterWorkspaceModel.identity(task), explicit:true};
        restoreMatcenterReadingPlace(container());
    }

    function submit() {
        const root = container();
        const jump = root.querySelector('.mc-number-jump');
        if (jump) return jump.click();
        const tasks = matcenterRenderSessions.get(root)?.tasks;
        if (tasks?.length === 1 && numeric.test(normalizeSearchText(input.value))) {
            goTo(tasks[0]);
        } else {
            input.blur();
            window.scrollTo({top:0, behavior:'instant'});
        }
    }

    function init() {
        for (const card of byId('gradeSwitcher').querySelectorAll('.grade-card')) {
            grade.add(new Option(card.querySelector('.grade-card-title').textContent.trim(), card.dataset.grade));
        }
        layout();
        phone.addEventListener('change', layout);
        grade.addEventListener('change', () => setCurrentGrade(grade.value));
        searchButton.addEventListener('click', openSearch);
        byId('mcCloseSearch').addEventListener('click', closeSearch);
        input.addEventListener('input', () => {
            if (enabled()) window.scrollTo({top:0, behavior:'instant'});
        });
        document.addEventListener('keydown', event => {
            if (!enabled() || event.defaultPrevented || event.isComposing || bar.closest('[inert]') ||
                document.querySelector('dialog[open], #sidebar.open, #hintOverlay:not(.hidden), .status-dropdown, .modal.active')) return;
            if (event.key === 'Escape' && bar.classList.contains('mc-searching')) {
                event.preventDefault();
                closeSearch();
            } else if (((event.ctrlKey || event.metaKey) && event.code === 'KeyK') ||
                (event.key === '/' && !event.target.closest('input,textarea,[contenteditable]') &&
                    !(CSS.supports('selector(select:open)') && document.querySelector('select:open')))) {
                event.preventDefault();
                openSearch();
            }
        }, true);
        for (const panel of [filters,view]) {
            panel.addEventListener('click', event => {
                if (event.target === panel && event.clientY < panel.getBoundingClientRect().top) panel.close();
            });
        }
        filters.addEventListener('close', () => toggle.setAttribute('aria-expanded','false'));
        filters.addEventListener('change', () => window.scrollTo({top:0, behavior:'instant'}));
        filters.querySelector('.mc-phone-secondary').addEventListener('click', event => {
            if (event.target.closest('button')) filters.close();
        });
        byId('mcResetFilters').addEventListener('click', () => {
            byId('mcSearchScope').value = 'section';
            byId('mcSubject').value = '';
            byId('statusFilter').value = '';
            byId('statusFilter').classList.remove('has-filter');
            searchStatusFilter = 'all';
            setCurrentFilter('all-tasks', {scrollTop:true});
            filters.close();
        });
        byId('mcPhoneView').addEventListener('click', () => {
            view.querySelector('[data-mode=focus]').disabled = !container().querySelector('.task-card[data-task-key]');
            view.showModal();
        });
        view.addEventListener('click', event => {
            if (event.target.dataset.mode) chooseMode(event.target.dataset.mode);
        });
        let last = 0;
        window.addEventListener('scroll', () => {
            if (!enabled()) return;
            const y = Math.max(0, window.scrollY);
            if (y > 112 && Math.abs(y - last) < 12) return;
            bar.classList.toggle('mc-short', y > 112 && y > last && !bar.classList.contains('mc-searching'));
            last = y;
        }, {passive:true});
    }
    return {init,enabled,height,sync,syncMode,syncFilters,openSearch,openFilters,submit,suggest};
})();
