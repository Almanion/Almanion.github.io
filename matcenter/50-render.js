// ============================================
// ОТОБРАЖЕНИЕ ЗАДАЧ
// ============================================

// Перед перерисовкой списка сохраняем, какие карточки были раскрыты —
// иначе автообновление, refresh и поиск закрывают все открытые условия разом.
function captureTaskCardUiState(container) {
    const open = new Set();
    const hintOpen = new Set();
    if (!container) return { open, hintOpen };

    container.querySelectorAll('.task-card[data-solved-key]').forEach(card => {
        const key = card.dataset.solvedKey;
        if (!key) return;
        if (card.classList.contains('open')) open.add(key);
        if (card.classList.contains('hint-open')) hintOpen.add(key);
    });
    return { open, hintOpen };
}

function setTaskHintExpanded(card, expanded) {
    const button = card.querySelector('.mc-task-hint-toggle');
    const panel = card.querySelector('.task-hint');
    if (!button || !panel) return;

    const label = expanded ? 'Скрыть подсказку' : 'Показать подсказку';
    card.classList.toggle('hint-open', expanded);
    panel.hidden = !expanded;
    button.setAttribute('aria-expanded', String(expanded));
    button.setAttribute('aria-label', label);
    button.title = label;
    if (expanded) renderLatexInElement(panel);
}

function restoreTaskCardUiState(container, uiState) {
    if (!container || !uiState) return;

    container.querySelectorAll('.task-card[data-solved-key]').forEach(card => {
        const key = card.dataset.solvedKey;
        if (!key) return;

        if (uiState.open.has(key)) {
            card.classList.add('open');
            const toggleBtn = card.querySelector('.task-condition-toggle');
            if (toggleBtn) {
                toggleBtn.innerHTML = '<span class="toggle-icon">▲</span> Скрыть условие';
                toggleBtn.setAttribute('aria-expanded', 'true');
            }
            const descEl = card.querySelector('.task-description');
            if (descEl && typeof renderLatexInElement === 'function') {
                renderLatexInElement(descEl);
            }
        }

        if (uiState.hintOpen.has(key)) setTaskHintExpanded(card, true);
    });
}

// Длинные подборки не должны создавать сотни тяжёлых карточек до первого кадра.
// Рисуем ближайшую порцию, а следующие добавляем при приближении к концу списка.
// Каждый новый фильтр отменяет незавершённую работу предыдущего.
const MATCENTER_INITIAL_RENDER_COUNT = 48;
const MATCENTER_RENDER_BATCH_COUNT = 72;
const matcenterRenderSessions = new WeakMap();
let matcenterRenderRevision = 0;

function cancelMatcenterRender(container) {
    if (!container) return;
    const session = matcenterRenderSessions.get(container);
    if (!session) return;
    session.cancelled = true;
    if (typeof MatcenterSheets !== 'undefined') MatcenterSheets.clean(session);
    if (session.observer) session.observer.disconnect();
    if (session.frameId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(session.frameId);
        else clearTimeout(session.frameId);
    }
    matcenterRenderSessions.delete(container);
}

function invalidateMatcenterRenderCache() {
    closeMatcenterStatusMenu();
    matcenterRenderRevision += 1;
    document.querySelectorAll('.tasks-container').forEach(container => {
        cancelMatcenterRender(container);
        delete container.dataset.renderKey;
    });
}

function getMatcenterRenderKey(tasks, containerId) {
    const identity = task => {
        if (typeof MatcenterWorkspaceModel !== 'undefined') return MatcenterWorkspaceModel.identity(task);
        const endpoint = Number.isInteger(task?._endpointIdx) ? task._endpointIdx : '';
        const key = task?.taskId || task?.numberText || task?.number || '';
        return `${endpoint}:${key}`;
    };
    let fingerprint = 2166136261;
    tasks.forEach(task => {
        const value = identity(task);
        for (let index = 0; index < value.length; index += 1) {
            fingerprint ^= value.charCodeAt(index);
            fingerprint = Math.imul(fingerprint, 16777619);
        }
    });
    return [
        matcenterRenderRevision,
        currentGrade,
        currentFilter,
        containerId,
        isAdmin ? 'admin' : 'reader',
        tasks.length,
        (fingerprint >>> 0).toString(36)
    ].join('|');
}

function prepareMatcenterRender(container, tasks, containerId) {
    const renderKey = getMatcenterRenderKey(tasks, containerId);

    if (container.dataset.renderKey === renderKey && container.hasChildNodes()) {
        applyPersonalSolvedMarks(container);
        return { reused: true, renderKey };
    }

    cancelMatcenterRender(container);
    container.replaceChildren();
    container.dataset.renderKey = renderKey;
    return { reused: false, renderKey };
}

function queueMatcenterRenderBatch(session) {
    if (!session || session.cancelled || session.queued) return;
    session.queued = true;
    const run = () => {
        session.frameId = 0;
        session.queued = false;
        renderNextMatcenterBatch(session);
    };
    if (typeof requestAnimationFrame === 'function') session.frameId = requestAnimationFrame(run);
    else session.frameId = setTimeout(run, 0);
}

function appendMatcenterRenderSentinel(session) {
    if (session.nextIndex >= session.tasks.length || session.cancelled) return;
    const remaining = session.tasks.length - session.nextIndex;
    const sentinel = document.createElement('button');
    sentinel.type = 'button';
    sentinel.className = 'matcenter-render-more';
    sentinel.innerHTML = `<span>Показать ещё</span><small>Осталось ${remaining}</small>`;
    sentinel.addEventListener('click', () => queueMatcenterRenderBatch(session), { once: true });
    session.container.appendChild(sentinel);
    session.sentinel = sentinel;

    if (typeof IntersectionObserver !== 'function') return;
    if (session.observer) session.observer.disconnect();
    session.observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        session.observer.disconnect();
        queueMatcenterRenderBatch(session);
    }, { rootMargin: '700px 0px' });
    session.observer.observe(sentinel);
}

function renderNextMatcenterBatch(session) {
    if (!session || session.cancelled || matcenterRenderSessions.get(session.container) !== session) return;
    if (session.sentinel && session.sentinel.parentNode) session.sentinel.remove();
    session.sentinel = null;

    const count = session.nextIndex === 0 ? MATCENTER_INITIAL_RENDER_COUNT : MATCENTER_RENDER_BATCH_COUNT;
    const end = Math.min(session.nextIndex + count, session.tasks.length);
    const fragment = document.createDocumentFragment();
    for (let index = session.nextIndex; index < end; index += 1) {
        const task = session.tasks[index];
        try {
            const seriesKey = MatcenterWorkspaceModel.seriesKey(task);
            if (seriesKey !== session.lastSeriesKey) {
                const divider = seriesKey ? document.createElement('h2') : null;
                if (divider) {
                    divider.className = 'mc-series-divider';
                    divider.dataset.seriesKey = seriesKey;
                    divider.textContent = MatcenterWorkspaceModel.series(task).title;
                }
                const heading = typeof MatcenterSheets === 'undefined' ? divider : MatcenterSheets.heading(session, divider);
                if (heading) fragment.appendChild(heading);
            }
            session.lastSeriesKey = seriesKey;
            const element = createTaskElement(task);
            if (typeof MatcenterSheets !== 'undefined') MatcenterSheets.attach(session, element);
            fragment.appendChild(element);
        } catch (error) {
            console.error(`❌ Ошибка при создании элемента для задачи #${task && task.number} (индекс ${index}):`, error);
        }
    }
    session.nextIndex = end;
    applyPersonalSolvedMarks(fragment);
    restoreTaskCardUiState(fragment, session.uiState);
    session.container.appendChild(fragment);
    if (typeof MatcenterNavigator !== 'undefined') MatcenterNavigator?.schedule();
    if (typeof restoreMatcenterReadingPlace === 'function') restoreMatcenterReadingPlace(session.container);

    if (session.nextIndex < session.tasks.length) appendMatcenterRenderSentinel(session);
    else {
        if (session.observer) session.observer.disconnect();
        session.container.dataset.renderComplete = 'true';
    }
}

function displayTasks(tasks, containerId = 'tasksContainer', restoreUi) {
    const container = document.getElementById(containerId);
    if (!container) {
        console.warn(`⚠️ Контейнер ${containerId} не найден!`);
        return;
    }
    
    if (!tasks || !Array.isArray(tasks)) {
        console.warn(`⚠️ Некорректный массив задач`);
        return;
    }

    // A search can match the entire list, but with different disclosures.
    if (restoreUi) delete container.dataset.renderKey;
    const uiState = restoreUi || captureTaskCardUiState(container);
    const renderState = prepareMatcenterRender(container, tasks, containerId);
    if (renderState.reused) {
        if (typeof restoreMatcenterReadingPlace === 'function') restoreMatcenterReadingPlace(container);
        return;
    }
    
    if (tasks.length === 0) {
        // An empty collection is not an empty grade until its request succeeds.
        // Never claim there are no tasks behind the access/loading screen.
        if (typeof matcenterTasksState !== 'undefined' && matcenterTasksState !== 'ready') {
            container.replaceChildren();
            return;
        }
        if (getTasksForCurrentGrade().length === 0) {
            showEmptyGradeMessage(container);
        } else {
            // Фильтр/поиск ничего не нашёл — но в классе задачи есть.
            // Показываем дружелюбное empty state с подсказкой "сбросить фильтры".
            const searchInput = document.getElementById('searchInput');
            const hasSearch = searchInput && searchInput.value && searchInput.value.trim().length > 0;
            const favorites = currentFilter === 'favorites';
            container.innerHTML = `
                <div class="empty-grade-message">
                    <svg class="empty-grade-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:48px;height:48px;opacity:0.5;">
                        <circle cx="11" cy="11" r="8"/>
                        <path d="m21 21-4.3-4.3"/>
                    </svg>
                    <p>${hasSearch ? 'По вашему запросу ничего не найдено' :
                        favorites ? 'В этом разделе пока нет избранных задач. Нажмите на закладку рядом с задачей.' :
                        containerId === 'toSolveContainer' ? 'Все задачи решены или разобраны' : 'В этой категории пока нет задач'}</p>
                    <button type="button" class="empty-grade-reset" style="margin-top:1rem;padding:0.5rem 1rem;background:var(--accent-color);color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:0.9rem;">Сбросить фильтры</button>
                </div>
            `;
            const resetBtn = container.querySelector('.empty-grade-reset');
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    resetMatcenterTaskFilters();
                    refreshCurrentView();
                    rememberMatcenterRoute();
                });
            }
        }
        return;
    }
    
    // Летние серии выдаются целиком, удобнее по возрастанию (1, 2, 3, …).
    // Обычные классы — по убыванию (свежие задачи сверху).
    const ascending = currentGrade === 'grade-camp-2026'
        || (typeof currentGrade === 'string' && currentGrade.indexOf('summer') !== -1);
    const sortedTasks = [...tasks].sort((a, b) => {
        const sa = MatcenterWorkspaceModel.series(a), sb = MatcenterWorkspaceModel.series(b);
        if (sa && sb) {
            const group = sb.year.localeCompare(sa.year) || (ascending ? sa.date.localeCompare(sb.date) : sb.date.localeCompare(sa.date))
                || (ascending ? sa.title.localeCompare(sb.title, 'ru', {numeric:true})
                    : sb.title.localeCompare(sa.title, 'ru', {numeric:true}))
                || MatcenterWorkspaceModel.seriesKey(a).localeCompare(MatcenterWorkspaceModel.seriesKey(b));
            return group || a.number - b.number;
        }
        if (!!sa !== !!sb) return sa ? -1 : 1;
        return ascending ? a.number - b.number : b.number - a.number;
    });

    delete container.dataset.renderComplete;
    const session = {
        container,
        tasks: sortedTasks,
        nextIndex: 0,
        uiState,
        observer: null,
        sentinel: null,
        frameId: 0,
        queued: false,
        cancelled: false
    };
    matcenterRenderSessions.set(container, session);
    renderNextMatcenterBatch(session);
}

// A task leaving a status filter must not reset a long list to the first
// batch or rebuild the other cards (including their already typeset math).
function patchMatcenterStatusFilter(containerId, remaining, task) {
    const container = document.getElementById(containerId);
    const session = matcenterRenderSessions.get(container);
    if (!session) return false;
    const renderKey = getMatcenterRenderKey(remaining, containerId);
    if (container.dataset.renderKey === renderKey) return true;
    if (session.tasks.length !== remaining.length + 1 || remaining.includes(task)) return false;
    const index = session.tasks.indexOf(task);
    if (index < 0 || index >= session.nextIndex) return false;
    const key = MatcenterWorkspaceModel.identity(task);
    const card = Array.from(container.querySelectorAll('.task-card')).find(node => node.dataset.taskKey === key);
    if (!card) return false;
    const divider = card.previousElementSibling;
    const series = MatcenterWorkspaceModel.seriesKey(task);
    const next = index + 1 < session.nextIndex ? session.tasks[index + 1] : null;
    if (divider?.classList.contains('mc-sheet-head') && (!next || MatcenterWorkspaceModel.seriesKey(next) !== series)) {
        divider.remove();
    }
    session.tasks.splice(index, 1);
    session.nextIndex--;
    session.lastSeriesKey = session.nextIndex ? MatcenterWorkspaceModel.seriesKey(session.tasks[session.nextIndex - 1]) : '';
    card.remove();
    MatcenterSheets.removed(session, card, index);
    container.dataset.renderKey = renderKey;
    return true;
}

const matcenterStatusClasses = { 'От': 'postponed', 'П': 'with-hint', 'Н': 'current-series', 'Р': 'solved' };
const matcenterStatusIcons = {
    'Р': 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1ZM12 6v14m2-9 1.5 1.5L18 9',
    'П': 'M9 18h6m-5 4h4m-2-20a6 6 0 0 0-4 10.5c.7.6 1 1.5 1 2.5h6c0-1 .3-1.9 1-2.5A6 6 0 0 0 12 2Z',
    'Н': 'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
    'От': 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2'
};

function paintTaskStatus(card, task) {
    const status = task.status || '';
    for (const [code, name] of Object.entries(matcenterStatusClasses)) {
        card.classList.toggle(name, code === status);
    }
    const badge = card.querySelector('button.task-status-badge');
    if (!badge) return;
    const saving = matcenterStatusWrites.has(MatcenterWorkspaceModel.identity(task));
    const label = getStatusText(status) || 'Без статуса';
    badge.querySelector('.mc-status-flag path').setAttribute('d', matcenterStatusIcons[status] || 'M5 12h14M12 5v14');
    badge.classList.toggle('empty', !status);
    const text = status ? label : '+ статус';
    badge.querySelector('.mc-status-text').textContent = status === 'П' ? '' : text;
    badge.title = label + (saving ? ' · Сохраняется…' : ' · Изменить статус');
    badge.setAttribute('aria-busy', String(saving));
}

function createTaskElement(task) {
    // Валидация данных задачи
    if (!task || task.number === undefined || task.number === null || isNaN(task.number)) {
        console.warn('⚠️ Пропускаем задачу без номера:', task);
        const emptyCard = document.createElement('div');
        emptyCard.style.display = 'none';
        return emptyCard;
    }

    // Псевдо-задача (раздел или вводный текст) — дробный номер вида 0.5, 8.5 и т.д.
    if (!Number.isInteger(task.number)) {
        const banner = document.createElement('div');
        banner.className = 'task-section-banner';
        const inner = document.createElement('div');
        inner.className = 'task-section-banner-inner';
        inner.textContent = task.description || '';
        banner.appendChild(inner);
        // KaTeX-рендер формул, если есть
        if (typeof renderLatexInElement === 'function') {
            setTimeout(() => renderLatexInElement(banner), 0);
        }
        return banner;
    }

    const taskCard = document.createElement('div');
    taskCard.className = 'task-card';
    const solvedKey = getSolvedTaskKey(task);
    const personallySolved = isTaskPersonallySolved(task);
    taskCard.dataset.solvedKey = solvedKey;
    if (personallySolved) taskCard.classList.add('user-solved');

    // В летних сериях статусов нет вообще — не подкрашиваем карточки и не показываем бейдж.
    const isSummerTask = isSummerGrade(task.grade);

    // Безопасное получение numberText
    const numberText = task.numberText || String(task.number);
    const taskDomKey = escapeHtml(encodeURIComponent(MatcenterWorkspaceModel.identity(task) + currentFilter));
    
    // Отображаем номер с пометкой если есть (с защитой от XSS!)
    const safeNumberText = escapeHtml(numberText.replace(/^\d+\s*/, ''));
    const displayNumber = numberText !== String(task.number)
        ? `${escapeHtml(String(task.number))} <span class="task-note">${safeNumberText}</span>`
        : escapeHtml(String(task.number));
    const solvedTitle = personallySolved
        ? 'Убрать отметку «решено»'
        : (personalSolvedUser ? 'Отметить задачу как решённую' : 'Войдите в аккаунт, чтобы сохранять решённые задачи');
    
    // Безопасное получение description
    const description = task.description || 'Условие не указано';
    
    // Проверяем наличие подсказки.
    // В летних сериях подсказок нет в принципе — не показываем ни кнопку,
    // ни (для админа) кнопку добавления подсказки.
    const hint = task.hint || null;
    const hasHint = hint !== null && !isSummerTask;

    const hintId = `hint-${taskDomKey}`;
    const hintToggleHTML = hasHint ? `
        <button type="button" class="mc-task-hint-toggle" aria-expanded="false" aria-controls="${hintId}" aria-label="Показать подсказку" title="Показать подсказку">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6m-5 4h4m-2-20a6 6 0 0 0-4 10.5c.7.6 1 1.5 1 2.5h6c0-1 .3-1.9 1-2.5A6 6 0 0 0 12 2Z"/></svg>
        </button>
    ` : '';
    const editHintLabel = hasHint ? 'Изменить подсказку' : 'Добавить подсказку';
    const adminButtonHTML = isAdmin && !isSummerTask ? `
        <button type="button" class="mc-task-hint-edit" aria-haspopup="dialog" aria-label="${editHintLabel}" title="${editHintLabel}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/></svg>
        </button>
    ` : '';
    
    // У всех редактируемых задач одна и та же кнопка, в том числе у «П».
    let statusBadgeHTML = '';
    if (!isSummerTask && isAdmin) {
        statusBadgeHTML = `<button type="button" class="task-status-badge clickable" data-task-number="${escapeHtml(numberText)}" aria-haspopup="menu" aria-expanded="false"
            aria-label="Изменить статус задачи ${escapeHtml(numberText)}">
            <svg class="mc-status-flag" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path/></svg>
            <span class="mc-status-text"></span>
        </button>`;
    } else if (!isSummerTask && task.status && task.status !== 'П') {
        statusBadgeHTML = `<div class="task-status-badge">
            <svg class="mc-status-flag" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${matcenterStatusIcons[task.status] || ''}"/></svg>
            ${escapeHtml(getStatusText(task.status))}</div>`;
    }
    
    taskCard.innerHTML = `
        <div class="task-header">
            <div class="task-number-wrap">
                <button type="button"
                    class="task-solved-check${personallySolved ? ' is-solved' : ''}"
                    aria-pressed="${personallySolved ? 'true' : 'false'}"
                    aria-label="${personallySolved ? 'Убрать отметку «решено»' : 'Отметить задачу как решённую'}"
                    title="${escapeHtml(solvedTitle)}">
                    <svg class="task-solved-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                    <span class="task-solved-burst" aria-hidden="true"></span>
                </button>
                <span class="task-number">
                    <span class="task-number-label"><span class="mc-num-prefix">Задача </span>${displayNumber}</span>
                </span>
                <span class="task-solved-caption" ${personallySolved ? '' : 'hidden'}>решено</span>
            </div>
            <div class="mc-task-tools">${statusBadgeHTML}<div class="mc-task-actions">${hintToggleHTML}${adminButtonHTML}</div></div>
        </div>
        <div class="mc-condition-row">
        <button type="button" class="task-toggle task-condition-toggle" aria-expanded="false" aria-controls="description-${taskDomKey}">
            <span class="toggle-icon">▼</span>
            Показать условие
        </button>
        <div class="task-description" id="description-${taskDomKey}">
            <div class="task-description-inner">${escapeHtml(description)}</div>
        </div>
        </div>
        ${hasHint ? `<div class="task-hint" id="${hintId}" data-hint-id="${hintId}" hidden>${escapeHtml(hint.trim())}</div>` : ''}
    `;
    if (!isSummerTask) paintTaskStatus(taskCard, task);
    if (typeof decoratePersonalTaskParts === 'function') decoratePersonalTaskParts(taskCard, task);
    
    // Обработчик раскрытия/скрытия условия
    const toggleBtn = taskCard.querySelector('.task-condition-toggle');

    if (toggleBtn) {
        // On wide screens the disclosure is in the toolbar. Keep the
        // one-line preview clickable without intercepting text selection.
        taskCard.querySelector('.task-description').addEventListener('click', () => {
            if (!taskCard.classList.contains('open') && window.getSelection()?.isCollapsed) toggleBtn.click();
        });
        toggleBtn.addEventListener('click', () => {
            const isOpen = taskCard.classList.toggle('open');
            toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            toggleBtn.innerHTML = isOpen
                ? '<span class="toggle-icon">▲</span> Скрыть условие'
                : '<span class="toggle-icon">▼</span> Показать условие';

            // Рендерим LaTeX-формулы при первом раскрытии условия
            if (isOpen) {
                const descEl = taskCard.querySelector('.task-description');
                if (descEl && !descEl.dataset.latexRendered && typeof renderLatexInElement === 'function') {
                    renderLatexInElement(descEl);
                }
            }
        });
    }
    
    // Обработчик раскрытия/скрытия подсказки
    taskCard.querySelector('.mc-task-hint-toggle')?.addEventListener('click', () => {
        setTaskHintExpanded(taskCard, !taskCard.classList.contains('hint-open'));
    });
    
    // Обработчик кнопки админа для добавления/изменения подсказки
    const adminButton = taskCard.querySelector('.mc-task-hint-edit');
    if (adminButton) {
        adminButton.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
                if (typeof showHintModal !== 'function') {
                    await window.MatcenterRuntime?.ensure('hints');
                }
                if (typeof showHintModal === 'function') showHintModal(task, hint || '');
            } catch (error) {
                console.error('Не удалось загрузить редактор подсказки:', error);
                if (typeof showToast === 'function') showToast('Не удалось открыть редактор подсказки', 'error');
            }
        });
    }

    const solvedToggle = taskCard.querySelector('.task-solved-check');
    if (solvedToggle) {
        solvedToggle.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            togglePersonalSolvedTask(task, taskCard);
        });
    }
    
    // Обработчик клика на статус для админов
    if (isAdmin) {
        const statusControl = taskCard.querySelector('.task-status-badge.clickable');
        if (statusControl) {
            statusControl.addEventListener('click', (e) => {
                e.stopPropagation();
                showStatusDropdown(statusControl, task);
            });
        }
    }
    
    if (typeof decorateMatcenterTaskCard === 'function') decorateMatcenterTaskCard(taskCard, task);
    return taskCard;
}

function getStatusText(status) {
    const statusMap = {
        'Р': 'Разобрано',
        'П': 'Подсказка',
        'Н': 'Серия',
        'От': 'Отложена'
    };
    return statusMap[status] || status;
}

function updateTaskFieldView(key, field, value) {
    const task = allTasks.find(item => MatcenterWorkspaceModel.identity(item) === key);
    if (!task) return;
    const changed = (task[field] || '') !== value;
    task[field] = value;
    document.querySelectorAll('.task-card[data-task-key]').forEach(card => {
        if (card.dataset.taskKey !== key) return;
        if (changed && activeMatcenterStatusMenu && card.contains(activeMatcenterStatusMenu.trigger)) {
            closeMatcenterStatusMenu(true);
        }
        if (field === 'subject') MatcenterSheets.paintSubject(card, task);
        else paintTaskStatus(card, task);
    });
    if (!changed) return;
    MatcenterNavigator?.schedule();
    if (field === 'status' && task.grade === currentGrade) updateStatistics(getTasksForCurrentGrade(), { statusOnly: true });
    const filtered = field === 'subject' ? document.getElementById('mcSubject').value || document.getElementById('searchInput').value
        : currentFilter !== 'all-tasks' || document.getElementById('statusFilter').value;
    if (filtered) {
        runSearch({ statusChange: task });
    }
}

// One request per task and field at a time. A later choice replaces any queued value,
// and a response for an older choice never repaints the card over it.
async function selectTaskField(task, field, value) {
    const isSubject = field === 'subject';
    if (!isAdmin || (!isSubject && isSummerGrade(task.grade)) || value === (task[field] || '')) return;
    const writes = isSubject ? matcenterSubjectWrites : matcenterStatusWrites;
    const key = MatcenterWorkspaceModel.identity(task);
    const pending = writes.get(key);
    if (pending) {
        pending.desired = value;
        updateTaskFieldView(key, field, value);
        return;
    }

    const write = { confirmed: task[field] || '', desired: value };
    writes.set(key, write);
    updateTaskFieldView(key, field, value);
    while (true) {
        const sent = write.desired;
        let failure;
        try {
            if (isSubject) await changeTaskSubject(task, sent);
            else await changeTaskStatus(task, sent);
        } catch (error) {
            failure = error;
        }
        if (writes.get(key) !== write) return; // вышли из аккаунта
        if (!failure) {
            write.confirmed = sent;
            rememberSavedTaskField(key, field, sent);
        }
        if (write.desired !== sent && isAdmin) continue;

        writes.delete(key);
        updateTaskFieldView(key, field, write.confirmed);
        if (failure) {
            const label = isSubject ? 'тип' : 'статус';
            const message = `Не удалось сохранить ${label} задачи №${task.numberText || task.number}. Восстановлен прежний ${label}.`;
            if (window.AlmanionToast) window.AlmanionToast.show(message, { type: 'error' });
            else showPersonalSolvedNotice(message);
        }
        return;
    }
}

let activeMatcenterStatusMenu = null;

function closeMatcenterStatusMenu(returnFocus = false) {
    const menu = activeMatcenterStatusMenu;
    if (!menu) return;
    activeMatcenterStatusMenu = null;
    menu.events.abort();
    menu.dropdown.remove();
    menu.trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) menu.trigger.focus({ preventScroll: true });
}

function showStatusDropdown(trigger, task, field = 'status') {
    const wasOpen = activeMatcenterStatusMenu?.trigger === trigger;
    closeMatcenterStatusMenu();
    if (wasOpen || !isAdmin) return;

    const dropdown = document.createElement('div');
    const isSubject = field === 'subject';
    dropdown.className = isSubject ? 'status-dropdown mc-subject-dropdown' : 'status-dropdown';
    dropdown.setAttribute('role', 'menu');
    dropdown.setAttribute('aria-label', (isSubject ? 'Тип' : 'Статус') + ' задачи ' + task.numberText);
    const events = new AbortController();
    const { signal } = events;
    activeMatcenterStatusMenu = { trigger, dropdown, events };
    trigger.setAttribute('aria-expanded', 'true');

    const codes = isSubject ? [...Object.keys(MatcenterWorkspaceModel.subjects), ''] : ['Н', 'Р', 'П', 'От', ''];
    const current = codes.includes(task[field]) ? task[field] : '';
    const options = codes.map(code => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'status-option';
        option.classList.toggle('current', code === current);
        option.setAttribute('role', 'menuitemradio');
        option.setAttribute('aria-checked', String(code === current));
        option.tabIndex = -1;
        if (isSubject) {
            const badge = document.createElement('span');
            badge.textContent = code || MatcenterWorkspaceModel.autoSubject(task);
            option.append(badge, code ? MatcenterWorkspaceModel.subjects[code] : 'Автоматически');
            option.dataset.subjectCode = code;
        } else {
            option.textContent = getStatusText(code) || 'Без статуса';
            option.dataset.statusCode = code;
        }
        option.addEventListener('click', event => {
            event.stopPropagation();
            closeMatcenterStatusMenu(true);
            selectTaskField(task, field, code);
        });
        dropdown.appendChild(option);
        return option;
    });

    document.body.appendChild(dropdown);
    function positionMenu() {
        const rect = trigger.getBoundingClientRect();
        if (!trigger.isConnected || rect.bottom < 0 || rect.top > innerHeight) return closeMatcenterStatusMenu();
        const pad = 10;
        const below = rect.bottom + 5;
        const above = rect.top - dropdown.offsetHeight - 5;
        const top = below + dropdown.offsetHeight <= innerHeight - pad ? below
            : above >= pad ? above : innerHeight - pad - dropdown.offsetHeight;
        const left = isSubject ? rect.left : rect.right - dropdown.offsetWidth;
        dropdown.style.left = Math.max(pad, Math.min(left, innerWidth - dropdown.offsetWidth - pad)) + 'px';
        dropdown.style.top = Math.max(pad, top) + 'px';
    }
    positionMenu();
    const selected = dropdown.querySelector('.current') || options[0];
    selected.focus({ preventScroll: true });
    if (selected.offsetTop + selected.offsetHeight > dropdown.clientHeight) {
        dropdown.scrollTop = selected.offsetTop + selected.offsetHeight - dropdown.clientHeight;
    }

    dropdown.addEventListener('keydown', event => {
        const index = options.indexOf(document.activeElement);
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key];
        if (event.key === 'Tab') return closeMatcenterStatusMenu(true);
        if (event.key === 'Escape') {
            event.preventDefault();
            closeMatcenterStatusMenu(true);
        } else if (typeof next === 'number') {
            event.preventDefault();
            options[(next + options.length) % options.length].focus();
        }
    });
    document.addEventListener('click', event => {
        if (!dropdown.contains(event.target) && !trigger.contains(event.target)) closeMatcenterStatusMenu();
    }, { capture: true, signal });
    window.addEventListener('scroll', positionMenu, { passive: true, signal });
    window.addEventListener('resize', positionMenu, { signal });
}

// Найти endpoint, к которому принадлежит задача (для админских операций).
// Если задача не нашлась — используем первый endpoint как запасной.
function getEndpointForTask(taskOrNumber) {
    const task = resolveTaskReference(taskOrNumber);
    if (task && typeof task._endpointIdx === 'number' && TASKS_ENDPOINTS[task._endpointIdx]) {
        return TASKS_ENDPOINTS[task._endpointIdx];
    }
    return TASKS_ENDPOINTS[0];
}

async function changeTaskSubject(task, newSubject) {
    const { taskNumber, grade, taskId } = getTaskMutationParams(task);
    const source = task._endpointIdx === MATCENTER_ACADEMIC_SOURCE_INDEX ? 'academicYearTasks'
        : task._endpointIdx === MATCENTER_CAMP_SOURCE_INDEX ? 'campTasks' : 'tasks';
    const data = await postMatcenterJson(getEndpointForTask(task), {
        action: 'changeSubject', taskNumber, grade, taskId, source, sourceSheet: task.sourceSheet,
        newSubject, idToken: await getMatcenterIdToken()
    }, { timeoutMs: 25000 });
    if (!data.success || data.subject !== newSubject) throw new Error(data.error || 'Тип задачи не сохранён');
}

// Изменить статус задачи на сервере
async function changeTaskStatus(taskOrNumber, newStatus) {
    const mutation = getTaskMutationParams(taskOrNumber);
    console.log(`🔄 Изменение статуса задачи №${mutation.taskNumber} на "${newStatus}"...`);

    const endpoint = getEndpointForTask(mutation.task || taskOrNumber);
    const payload = {
        action: 'changeStatus',
        taskNumber: mutation.taskNumber,
        newStatus: newStatus || '',
        grade: mutation.grade,
        taskId: mutation.taskId
    };
    
    try {
        const data = await postMatcenterJson(endpoint, {
            ...payload,
            idToken: await getMatcenterIdToken()
        });
        
        if (!data.success) {
            console.error('❌ Сервер вернул ошибку:', data.error);
            throw new Error(data.error || 'Ошибка при изменении статуса');
        }
        
        console.log('✅ Статус успешно изменён на сервере');
        return data;
        
    } catch (error) {
        console.error('❌ Не удалось изменить статус на сервере:', error);
        throw error;
    }
}

// Экранирование HTML для безопасности
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

