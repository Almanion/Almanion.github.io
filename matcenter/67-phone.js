/* Move the live controls so values, counters, listeners and URLs survive resizing. */
export default (() => {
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
    const taskPanel = byId('mcTaskPanel');
    const options = taskPanel.querySelector('.mc-task-options');
    let searchOrigin, last = 0;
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
            move(series, path, byId('mcPhoneTop'));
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
            document.querySelectorAll('.task-card[data-task-key]').forEach(decorate);
        } else {
            taskPanel.close();
            document.querySelectorAll('.mc-task-more').forEach(button => button.remove());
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
        MatcenterNavigator?.layout();
    }

    function search(active) {
        bar.classList.toggle('mc-searching', active);
        searchButton.setAttribute('aria-expanded', String(active));
        bar.classList.remove('mc-short');
    }

    function openSearch() {
        if (!bar.classList.contains('mc-searching')) {
            const root = container();
            const ui = MatcenterSheets.captureReadingState(root);
            const place = currentMatcenterReadingPlace();
            if (place) {
                place.short = bar.classList.contains('mc-short');
                place.focused = root.classList.contains('mc-focusing');
            }
            searchOrigin = {route:matcenterRouteState(), ui, place, y:window.scrollY};
        }
        search(true);
        input.focus({preventScroll:true});
        input.select();
    }

    function closeSearch() {
        clearTimeout(matcenterQueryTimer);
        input.blur();
        const origin = searchOrigin;
        searchOrigin = null;
        if (origin && !origin.edited && JSON.stringify(origin.route) === JSON.stringify(matcenterRouteState())) {
            search(false);
            window.scrollTo({top:origin.y, behavior:'instant'});
            // Keep the filters accessible when dismissing an empty search.
            restoreHeader(false);
            searchButton.focus({preventScroll:true});
            return;
        }
        if (origin && origin.route.grade === currentGrade) {
            restoreMatcenterRoute(origin.route, origin.place, origin.ui);
            rememberMatcenterRoute(false, true);
            safeSet(FILTER_STORAGE_KEY, currentFilter);
            if (!origin.place) window.scrollTo({top:origin.y, behavior:'instant'});
        } else if (input.value) {
            input.value = '';
            byId('searchClearBtn').classList.remove('visible');
            rememberMatcenterRoute(false);
            refreshCurrentView();
        }
        search(false);
        searchButton.focus({preventScroll:true});
    }

    function restoreHeader(short) {
        last = window.scrollY;
        if (enabled()) bar.classList.toggle('mc-short', short && last > 112);
    }

    function decorate(card) {
        if (!enabled() || card.querySelector('.mc-task-more')) return;
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'mc-task-more';
        more.setAttribute('aria-label', 'Действия с задачей № ' + card.dataset.number);
        more.setAttribute('aria-haspopup','dialog');
        more.setAttribute('aria-controls',taskPanel.id);
        if (card.querySelector('.mc-task-hint-toggle')) more.title = 'Есть подсказка';
        more.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
        card.querySelector('.mc-task-actions').before(more);
        more.addEventListener('click', () => showActions(card,more));
    }

    // Keep the original handlers for permissions, copying, focus and hints.
    function showActions(card, more) {
        closeMatcenterStatusMenu();
        byId('mcTaskTitle').textContent = 'Задача № ' + card.dataset.number;
        options.replaceChildren();
        function row(selector, label, icon) {
            const action = card.querySelector(selector);
            if (!action) return;
            const item = document.createElement('button');
            item.type = 'button';
            item.append((icon || action.querySelector('svg')).cloneNode(true), label || action.title);
            item.onclick = () => {
                taskPanel.close();
                if (!card.isConnected || !authToken) return;
                more.focus({preventScroll:true});
                action.click();
            };
            options.append(item);
        }
        row('.mc-number-focus', card.classList.contains('mc-focused') ? 'Вернуться к серии' : 'Открыть в фокусе',
            byId('mcPhoneView').querySelector('svg'));
        row('.mc-task-hint-toggle');
        row('.mc-task-link','Скопировать ссылку');
        row('.mc-task-hint-edit');
        taskPanel.showModal();
    }

    function reset() {
        searchOrigin = null;
        clearTimeout(matcenterQueryTimer);
        taskPanel.close();
        options.replaceChildren();
        byId('mcTaskTitle').textContent = '';
        byId('mcFormulaViewer')?.close();
    }

    async function enlargeFormula(event) {
        if (!enabled() || event.defaultPrevented || !window.getSelection()?.isCollapsed) return;
        const formula = event.target.closest('.katex') ||
            event.target.closest('.mc-long-formula, .katex-display')?.querySelector('.katex');
        if (!formula?.closest('.task-card.open .task-description, .task-hint, .mc-question-text')) return;
        const owner = formula.closest('dialog');
        try {
            const {showFormula} = await import('./78-formula-viewer.js?v=20261214-13');
            if (authToken && formula.isConnected && (!owner || owner.open) && !byId('mcFormulaViewer')) {
                showFormula(formula);
            }
        } catch (error) {
            showPersonalSolvedNotice('Не удалось увеличить формулу. Попробуйте ещё раз.');
        }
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
            if (id==='mcSearchScope' && select.value==='series' && input.value.trim() && MatcenterNavigator) continue;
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
        MatcenterSheets.selectMode(mode);
    }

    // Only jump when the number identifies a single matching task.
    function suggest(root, term, task) {
        if (!enabled() || !matcenterSelectedSeries || !numeric.test(term)) return;
        if (MatcenterWorkspaceModel.seriesKey(task) === matcenterSelectedSeries) return;
        cancelMatcenterRender(root);
        delete root.dataset.renderKey;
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
        return true;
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
        if (tasks?.length === 1 && numeric.test(MatcenterWorkspaceModel.parseQuery(input.value).text)) {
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
        // The fullscreen board handles its own clicks during bubbling.
        document.addEventListener('click', enlargeFormula, true);
        window.bindSheetDismiss?.(taskPanel, {
            getPanel: () => taskPanel,
            canStart: target => !target.closest('button'),
            close: () => taskPanel.close()
        });
        taskPanel.addEventListener('close', () => {
            if (!taskPanel.open) options.replaceChildren();
        });
        bar.querySelector('.mc-phone-top').addEventListener('click', event => {
            if (!event.target.matches('.mc-phone-top,#mcPhonePath') && !event.target.closest('#mcPhoneTop')) return;
            window.scrollTo({top:0, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
        });
        byId('mcCloseSearch').addEventListener('click', closeSearch);
        input.addEventListener('input', () => {
            if (searchOrigin) searchOrigin.edited = true;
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
        for (const panel of [filters,view,taskPanel,byId('mcNumbersPanel')]) {
            panel.addEventListener('click', event => {
                if (event.target !== panel) return;
                const rect = panel.getBoundingClientRect();
                if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) panel.close();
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
        window.addEventListener('scroll', () => {
            if (!enabled()) return;
            const y = Math.max(0, window.scrollY);
            if (y > 112 && Math.abs(y - last) < 12) return;
            bar.classList.toggle('mc-short', y > 112 && y > last && !bar.classList.contains('mc-searching'));
            last = y;
        }, {passive:true});
    }
    return {init,enabled,height,sync,syncMode,syncFilters,openSearch,openFilters,submit,suggest,decorate,restoreHeader,reset};
})();
