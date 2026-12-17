// Optional navigation layer. Reuse the active render session and the original
// task identities, including when two series share a task number.
import {onHold} from './70-hold.js?v=20261214-13';
import {createFavorites} from './69-favorites.js?v=20261214-1';
const $ = id => document.getElementById(id);
const model = MatcenterWorkspaceModel;
const container = () => $(getContainerIdForFilter());
const session = () => matcenterRenderSessions.get(container());
const byKey = new Map();
const phone = () => MatcenterPhone?.enabled();
const storage = name => 'matcenter_' + name + '_v1_' + (personalSolvedUser?.uid || 'guest');
const favorites = createFavorites(key => {
    paintFavorites();
    if (mapTasks.length) draw(true);
    if (!authToken || !allTasks.length) return;
    if (currentFilter === 'favorites') runSearch({statusChange:byKey.get(key)});
    else countFavorites(matcenterSearchPool().tasks);
});
let lastPlace = {}, series = [], current, drawn, mapTasks = [];
let frame, highlighter, undoTimer, desktopBar, scale, openMap, gradeButton;
let indexedTasks, dirty = true;
const numeric = /^(?:№\s*|#\s*|задача\s+)?\d+$/;

function button(text, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', action);
    return b;
}

function read(name) {
    try { return JSON.parse(safeGet(storage(name))); } catch (_) { return null; }
}

let board, boardRequest=0, boardOwner;
async function useBoard(action) {
    try {
        board ??= await import('./71-board.js?v=20261214-13');
        await action(board);
    } catch (error) {
        console.warn('Не загрузилась доска',error);
        showPersonalSolvedNotice('Не удалось открыть доску. Проверьте подключение и повторите попытку.');
    }
}
function openBoard(card,task) {
    const request=++boardRequest;
    useBoard(module=>{
        if (request===boardRequest && card.isConnected && card.classList.contains('mc-focused')) return module.open(card,task);
    });
}
function closeBoard() {
    boardRequest++;
    board?.close();
}
function installBoardSettings() {
    const tools=document.querySelector('.prefs-tools');
    if (!tools || $('mcBoardSettings')) return;
    const option=button('',()=>useBoard(module=>module.manage()));
    option.className='prefs-tool';
    option.id='mcBoardSettings';
    const icon=path=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg>';
    option.innerHTML=icon('M4 20l5-1 12-12-4-4L5 15zM14 6l4 4M13 20h8')+'<span>Рисунки на устройстве</span>'+icon('m9 5 7 7-7 7');
    tools.prepend(option);
}

function changeUser() {
    const owner=personalSolvedUser?.uid || null;
    if (owner!==boardOwner) {
        boardOwner=owner;
        boardRequest++;
        board?.reset();
        const card=container()?.querySelector('.task-card.mc-focused');
        const task=card && session()?.tasks.find(t=>model.identity(t)===card.dataset.taskKey);
        if (task) openBoard(card,task);
    }
    clearUndo();
    favorites.connect(personalSolvedUser,storage('favorites'));
    $('mcFavorites').title = favorites.synced() ? 'Избранное в аккаунте' : 'Избранное на этом устройстве';
    const resume = read('resume');
    lastPlace = resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {};
    paintFavorites();
    if (allTasks.length) countFavorites(matcenterSearchPool().tasks);
    if (currentFilter === 'favorites' && allTasks.length) refreshCurrentView();
    schedule();
}

function isFavorite(task) {
    return favorites.has(model.identity(task));
}

function countFavorites(tasks) {
    const count = tasks.filter(task=>Number.isInteger(task.number) && isFavorite(task)).length;
    const label = $('mcFavoriteCount');
    label.textContent = count;
    label.hidden = !$('searchInput').value.trim() && count===0;
    $('mcFavorites').setAttribute('aria-label','Избранное, '+count);
}

function searchActions(summary,{query,series,wholeArchive,acrossSeries}) {
    summary.classList.toggle('mc-scoped',!!query.text && !!series);
    if (!series || !query.text) return;
    const scope = $('mcSearchScope');
    const grade = getGradeTitle(currentGrade);
    const section = /^\d+ класс$/.test(grade) ? 'Весь '+grade : grade;
    const name = series.title.split('. ')[0];
    const reset = wholeArchive ? 'Весь архив' : section;
    if (phone()) {
        const label = document.createElement('span');
        label.textContent = acrossSeries ? reset : name;
        summary.replaceChildren(label);
    }
    const action = button(acrossSeries ? 'Только '+name.replace(/^Серия /,'серия ') : section,()=>{
        scope.value = acrossSeries ? 'series' : 'section';
        scope.dispatchEvent(new Event('change',{bubbles:true}));
        window.scrollTo({top:0,behavior:'instant'});
        summary.querySelector('button')?.focus({preventScroll:true});
    });
    action.className = 'mc-scope-switch';
    summary.append(action);
}

function paintBookmark(mark,key) {
    const active = favorites.has(key);
    if (mark.getAttribute('aria-pressed') === String(active)) return;
    mark.setAttribute('aria-pressed',String(active));
    mark.title = active ? 'Убрать из избранного' : 'Добавить в избранное';
}

function paintFavorites() {
    for (const b of document.querySelectorAll('.mc-focus-pages [data-key]')) {
        b.classList.toggle('mc-starred',favorites.has(b.dataset.key));
    }
    for (const mark of document.querySelectorAll('.mc-save-task')) {
        paintBookmark(mark,mark.closest('[data-task-key]').dataset.taskKey);
    }
}

function decorate(card) {
    if (!card.dataset.taskKey || card.querySelector('.mc-save-task')) return;
    const key = card.dataset.taskKey;
    const mark = button('', () => {
        const removedFromList = currentFilter === 'favorites' && favorites.has(key);
        const user = personalSolvedUser;
        favorites.toggle(key);
        if (removedFromList && !favorites.has(key)) {
            offerUndo('Закладка № '+card.dataset.number+' снята',()=>{
                if (user === personalSolvedUser && authToken && byKey.has(key) && !favorites.has(key)) {
                    favorites.toggle(key);
                }
            });
        }
    });
    mark.className = 'mc-save-task';
    mark.setAttribute('aria-label','Задача № ' + card.dataset.number + ' в избранном');
    paintBookmark(mark,key);
    const icon = $('mcFavorites').querySelector('svg').cloneNode(true);
    const check = document.createElementNS(icon.namespaceURI,'path');
    check.setAttribute('d','m8.6 9.9 2.3 2.3 4.5-4.6');
    check.setAttribute('class','mc-bookmark-check');
    icon.append(check);
    mark.append(icon);
    card.querySelector('.mc-task-actions').append(mark);
}

function clearUndo() {
    clearTimeout(undoTimer);
    $('mcUndo').hidden = true;
    $('mcUndo').querySelector('button').onclick = null;
}

function offerUndo(message,restore) {
    clearUndo();
    const note = $('mcUndo');
    note.querySelector('span').textContent = message;
    note.hidden = false;
    note.querySelector('button').onclick = () => {
        clearUndo();
        restore();
    };
    undoTimer = setTimeout(clearUndo,9000);
}

function rememberChange(task, entries) {
    if (isTaskPersonallySolved(task) || !entries.some(item => item.payload.solved)) return;
    const before = entries.map(({key,payload}) => ({
        key, part:payload.partId, solved:payload.partId ?
            isTaskPartPersonallySolved(task,payload.partId) : isTaskPersonallySolved(key)
    }));
    const user = personalSolvedUser;
    const key = model.identity(task);
    queueMicrotask(() => {
        if (user !== personalSolvedUser || !authToken || !isTaskPersonallySolved(task)) return;
        const version = entries.map(item => getPersonalSolvedEntryTime(personalSolvedMap[item.key]));
        offerUndo('№ ' + task.number + ' решена', () => {
            const latest = byKey.get(key);
            if (!latest || user !== personalSolvedUser || !authToken || !isTaskPersonallySolved(latest) ||
                before.some(({key},i) => getPersonalSolvedEntryTime(personalSolvedMap[key]) !== version[i])) {
                showPersonalSolvedNotice('Отметка уже изменилась');
                return;
            }
            const restore = before.map(({key,part,solved}) => {
                const payload = getSolvedTaskPayload(latest,solved);
                if (part) payload.partId = part;
                return {key,payload};
            });
            savePersonalSolvedEntries(latest,null,restore);
            applyPersonalSolvedMarks();
            if (currentFilter === 'to-solve' && currentGrade === latest.grade) {
                queueMicrotask(() => { if (session()?.tasks.includes(latest)) reveal(latest); });
            }
        });
    });
}

function resizeText(delta) {
    const percent = delta === 0 ? 100 : Math.min(140,Math.max(85,(Number(scale.dataset.size) || 100) + (delta || 0)));
    scale.dataset.size = percent;
    scale.children[0].disabled = percent === 85;
    scale.children[1].textContent = percent + '%';
    scale.children[2].disabled = percent === 140;
    document.body.style.setProperty('--mc-reader-scale',percent / 100);
    if (delta !== undefined) safeSet('matcenter_text_scale',String(percent));
}

function toggleGrades(open) {
    gradeButton.setAttribute('aria-expanded',String(open));
    if (open) $('gradeSwitcher').querySelector('.active')?.focus({preventScroll:true});
}

function layout() {
    const bar = $('mcPhone');
    const panel = $('mcNumbersPanel');
    panel.close();
    $('mcMapHome').append($('mcMap'));
    document.body.classList.remove('mc-more-filters');
    if (phone()) {
        $('mcViewPanel').append(scale);
        bar.querySelector('.mc-phone-tools').insertBefore(openMap,$('mcFilterToggle'));
    } else {
        const tools = document.querySelector('.matcenter-stats-section');
        tools.append(scale);
        tools.insertBefore(openMap,scale);
    }
    toggleGrades(false);
    sync();
}

function init() {
    installBoardSettings();
    window.addEventListener('almanion-settings-ready',installBoardSettings);
    const controls = $('mcNavigatorControls').content;
    scale = controls.querySelector('.mc-type-scale');
    const favorite = controls.querySelector('#mcFavorites');
    openMap = controls.querySelector('#mcChooseNumber');
    $('toSolveTasks').parentNode.after(favorite);
    syncFilterUI();
    favorite.addEventListener('click',()=>setCurrentFilter(currentFilter === 'favorites'?'all-tasks':'favorites',{scrollTop:true}));
    scale.dataset.size = safeGet('matcenter_text_scale');
    [-5,0,5].forEach((delta,i) => scale.children[i].onclick = () => resizeText(delta));
    resizeText();
    openMap.onclick = () => {
        const panel = $('mcNumbersPanel');
        panel.append($('mcMap'));
        draw(true);
        panel.showModal();
        $('mcNumbers').querySelector('[aria-current=true]')?.focus();
    };
    $('mcNumbersPanel').addEventListener('close',()=>{
        if (!$('mcNumbersPanel').open) {
            $('mcMapHome').append($('mcMap'));
            schedule();
        }
    });
    const header = document.querySelector('.matcenter-page-header');
    const grades = $('gradeSwitcher');
    desktopBar = document.createElement('div');
    desktopBar.className = 'mc-desk-bar';
    header.before(desktopBar);
    const picker = document.createElement('div');
    picker.className = 'mc-grade-picker';
    gradeButton = button('',()=>toggleGrades(gradeButton.getAttribute('aria-expanded') !== 'true'));
    gradeButton.id = 'mcGradeButton';
    gradeButton.setAttribute('aria-controls',grades.id);
    desktopBar.append(header,picker);
    picker.append(gradeButton,grades);
    if (!phone()) desktopBar.append($('mcSeriesRow'));
    desktopBar.append(document.querySelector('.mc-toolbar'));
    const modes = MatcenterSheets.createModes();
    modes.id = 'mcDesktopModes';
    document.querySelector('.matcenter-stats-section').append(modes);
    document.querySelectorAll('.mc-sheet-head .mc-sheet-modes').forEach(el=>el.remove());
    MatcenterSheets.syncModes();
    grades.addEventListener('click',()=>{
        toggleGrades(false);
        gradeButton.focus({preventScroll:true});
    });
    document.addEventListener('click',e=>{ if (!picker.contains(e.target)) toggleGrades(false); });
    picker.addEventListener('focusout',e=>{ if (!picker.contains(e.relatedTarget)) toggleGrades(false); });
    $('mcFilterToggle').addEventListener('click',()=>{
        document.body.classList.toggle('mc-more-filters',!phone() && $('mcFilterToggle').getAttribute('aria-expanded') === 'true');
    });
    document.addEventListener('keydown',event=>{
        if (phone() || !authToken || event.defaultPrevented || event.isComposing ||
            document.querySelector('dialog[open],.status-dropdown,#hintOverlay:not(.hidden),.modal.active')) return;
        if (event.key === 'Escape' && gradeButton.getAttribute('aria-expanded') === 'true') {
            toggleGrades(false);
            gradeButton.focus();
        } else if (event.key === 'Escape' && document.activeElement === $('searchInput')) {
            event.preventDefault();
            $('searchInput').value = '';
            $('searchInput').dispatchEvent(new Event('input'));
        } else if (((event.ctrlKey || event.metaKey) && event.code === 'KeyK') ||
            (event.key === '/' && !event.target.closest('input,textarea,select,[contenteditable]'))) {
            event.preventDefault();
            $('searchInput').focus();
            $('searchInput').select();
        }
    });
    $('searchInput').addEventListener('input',()=>{
        if (!phone()) window.scrollTo({top:0,behavior:'instant'});
    });
    document.body.classList.add('mc-nav-ready');
    changeUser();
    layout();
    document.querySelectorAll('.task-card[data-task-key]').forEach(decorate);
    window.addEventListener('scroll',track,{passive:true});
    document.addEventListener('focusin',event=>{
        if (event.target.closest('.task-card[data-task-key]')) track();
    });
    window.addEventListener('resize',schedule,{passive:true});
    window.addEventListener('pagehide',savePlace);
    document.addEventListener('visibilitychange',()=>{ if (document.hidden) savePlace(); });
}

function sync() {
    if (!phone() && $('mcSeriesRow').parentElement !== desktopBar) desktopBar.insertBefore($('mcSeriesRow'),desktopBar.lastElementChild);
    gradeButton.textContent = $('gradeSwitcher').querySelector('.active .grade-card-title')?.textContent || getGradeTitle(currentGrade);
    const scope = $('mcSearchScope');
    scope.querySelector('option[value=series]').disabled = !matcenterSelectedSeries;
    if (!matcenterSelectedSeries && scope.value === 'series') scope.value = 'section';
    const extra = ['current-series','postponed','unsolved'].includes(currentFilter);
    const active = extra || $('mcSubject').value || $('statusFilter').value || scope.value !== 'section';
    if (!phone()) $('mcFilterToggle').classList.toggle('mc-filtered',!!active);
    const input = $('searchInput');
    $('searchClearBtn').classList.toggle('visible',!!input.value);
    const searching = input.value.trim() && scope.value !== 'series';
    document.body.classList.toggle('mc-cross-series',!!searching);
    if (indexedTasks !== allTasks) {
        indexedTasks = allTasks;
        byKey.clear();
        for (const t of allTasks) byKey.set(model.identity(t),t);
    }
    series = model.seriesList(allTasks,currentGrade);
    const signature = JSON.stringify([currentGrade,matcenterSelectedSeries,series.map(s=>[s.key,s.title,matcenterSeriesRange(s)])]);
    const links = $('mcSeriesLinks');
    if (signature !== links.dataset.signature) {
        links.dataset.signature = signature;
        links.replaceChildren();
        const selected = getSelectedMatcenterSeries();
        const visible = series.slice(0,3);
        if (selected && !visible.some(s=>s.key===selected.key)) visible[2] = selected;
        for (const item of visible) {
            const b = button(item.title.replace(/^(Добавка №\s*\d+)\..*$/, '$1'),()=>{
                clearQuery();
                $('mcSeriesSelect').value = item.key;
                $('mcSeriesSelect').dispatchEvent(new Event('change'));
                window.scrollTo({top:0,behavior:'instant'});
            });
            const detail = document.createElement('small');
            detail.textContent = matcenterSeriesRange(item);
            b.append(detail);
            b.setAttribute('aria-pressed',String(selected?.key===item.key));
            links.append(b);
        }
    }
    $('mcNavigator').hidden = !authToken || !getTasksForCurrentGrade().some(t=>Number.isInteger(t.number));
    openMap.hidden = $('mcNavigator').hidden;
    schedule();
    highlightSoon();
}

let placeTimer, highlightTerms = '';
function track() {
    schedule(false);
    clearTimeout(placeTimer);
    placeTimer = setTimeout(savePlace,350);
}

function savePlace() {
    if (!authToken || matcenterPendingPlace || !current || current.grade !== currentGrade ||
        $('searchInput').value.trim() || !session()?.tasks.includes(current)) return;
    lastPlace[currentGrade] = model.identity(current);
    safeSet(storage('resume'),JSON.stringify(lastPlace));
}

function visibleTask() {
    const view = container();
    const card = view.querySelector('.task-card.mc-focused') || (() => {
        const top = Math.max(80,MatcenterPhone?.height() || 0);
        const active = document.activeElement?.closest('.task-card[data-task-key]');
        if (active && view.contains(active)) {
            const rect = active.getBoundingClientRect();
            if (rect.bottom > top && rect.top < innerHeight) return active;
        }
        const box = view.getBoundingClientRect();
        // Hit testing avoids walking the entire archive on every scroll.
        for (const y of [top+24,top+105,top+185]) {
            const found = document.elementFromPoint(box.x+box.width/2,y)?.closest('.task-card[data-task-key]');
            if (found && view.contains(found)) return found;
        }
        return Array.from(view.querySelectorAll('.task-card[data-task-key]:not(.mc-folded)')).find(el=>el.getBoundingClientRect().bottom>top);
    })();
    return byKey.get(card?.dataset.taskKey) || session()?.tasks.find(t=>Number.isInteger(t.number));
}

function schedule(refresh = true) {
    if (refresh) dirty = true;
    if (frame) return;
    frame = requestAnimationFrame(()=>{
        frame = 0;
        draw();
    });
}

let preview;
function numberPreview(b,task) {
    b.dataset.key=model.identity(task);
    b.classList.toggle('mc-starred',favorites.has(b.dataset.key));
    b.title='Удерживайте или нажмите Shift + Enter для просмотра';
    onHold(b,()=>previewTask(task));
}

function previewTask(task) {
    if (!task || !authToken || preview?.open) return;
    const dialog = preview = document.createElement('dialog');
    dialog.className = 'mc-preview';
    dialog.setAttribute('aria-labelledby','mcPreviewTitle');
    const title = document.createElement('strong');
    title.id = 'mcPreviewTitle';
    title.textContent = ['№ '+(task.numberText || task.number),model.series(task)?.title].filter(Boolean).join(' · ');
    const text = document.createElement('div');
    text.className = 'mc-question-text';
    text.textContent = task.description;
    const close = button('×',()=>dialog.close());
    close.setAttribute('aria-label','Закрыть');
    const go = button('Открыть задачу',()=>{
        dialog.close();
        jump(task);
    });
    dialog.append(title,close,text,go);
    dialog.onclick = e=>{
        if (e.target === dialog) {
            const r = dialog.getBoundingClientRect();
            if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
        }
    };
    dialog.onclose = ()=>{
        dialog.remove();
        if (dialog===preview) preview = null;
    };
    document.body.append(dialog);
    dialog.showModal();
    renderLatexInElement(text);
}

function draw(force = false) {
    if (!authToken || !$('mcNavigator') || $('mcNavigator').hidden) return;
    if (!force && $('mcNumbersPanel').open) return;
    const visible = visibleTask();
    if (!force && !dirty && current === visible) return;
    dirty = false;
    const key = visible ? model.seriesKey(visible) : matcenterSelectedSeries;
    const group = series.find(s=>s.key===key);
    const tasks = group?.tasks || (visible && visible.grade !== currentGrade
        ? session()?.tasks : getTasksForCurrentGrade()) || [];
    const numbered = tasks.filter(t=>Number.isInteger(t.number));
    current = visible || numbered[0];
    if (!current) return;
    const active = model.identity(current);
    if (phone() && !force) return;
    if (numbered.length > 24) numbered.sort((a,b)=>a.number-b.number);
    const offset = Math.max(0,Math.floor(numbered.indexOf(current)/24)*24);
    const page = numbered.slice(offset,offset+24).sort((a,b)=>a.number-b.number);
    const signature = JSON.stringify(page.map(model.identity));
    const grid = $('mcNumbers');
    const matches = new Set((session()?.tasks || []).map(model.identity));
    const restrict = !!$('searchInput').value.trim() || currentFilter !== 'all-tasks' ||
        $('mcSubject').value || $('statusFilter').value;
    if (signature !== drawn) {
        drawn = signature;
        grid.replaceChildren(...page.map((task,i)=>{
            const b = button(task.numberText || String(task.number),()=>jump(mapTasks[i]));
            b.dataset.key = model.identity(task);
            onHold(b,()=>previewTask(mapTasks[i]));
            return b;
        }));
    }
    mapTasks = page;
    $('mcMapTitle').textContent = (group && group.key !== matcenterSelectedSeries) ? group.title :
        (current.grade===currentGrade?'Задачи':'Весь архив');
    $('mcRange').textContent = matcenterSeriesRange({tasks:page});
    for (const [i,task] of page.entries()) {
        const b = grid.children[i];
        b.disabled = !!restrict && !matches.has(b.dataset.key);
        const fraction = getPersonalTaskSolvedFraction(task);
        const partial = fraction > 0 && fraction < 1;
        const label = fraction===1?'Решена':partial?'Решена частично, '+formatPersonalSolvedCount(fraction*100)+'%':task.status==='Р'?'Разобрана':'Не решена';
        b.classList.toggle('mc-done',fraction===1);
        b.classList.toggle('mc-partial',partial);
        if (partial) b.style.setProperty('--mc-part',fraction*100+'%');
        else b.style.removeProperty('--mc-part');
        b.classList.toggle('mc-reviewed',!fraction && task.status==='Р');
        b.setAttribute('aria-current',String(active===b.dataset.key));
        const starred = favorites.has(b.dataset.key);
        const info = label + (starred ? ' · В избранном' : '');
        b.classList.toggle('mc-starred',starred);
        b.setAttribute('aria-label','№ '+task.number+' · '+info);
        b.title = info + ' · Удерживайте или нажмите Shift + Enter для просмотра';
    }
    const resume = byKey.get(lastPlace[currentGrade]);
    const target = $('mcContinue');
    target.hidden = !resume || active === model.identity(resume);
    target.textContent = target.hidden ? '' : 'Продолжить · № ' + resume.number;
    target.onclick = target.hidden ? null : () => jump(resume);
}

function clearQuery() {
    $('searchInput').value = '';
    $('searchInput').blur();
    $('searchClearBtn').classList.remove('visible');
}

function reveal(task) {
    // Two quick number picks can land before the first animation frame.
    if (matcenterPlaceFrame) {
        cancelAnimationFrame(matcenterPlaceFrame);
        matcenterPlaceFrame = 0;
    }
    matcenterPendingPlace = {task:model.identity(task),explicit:true};
    restoreMatcenterReadingPlace(container());
    schedule();
}

function jump(task, direct = false) {
    if (!task || !authToken) return;
    $('mcNumbersPanel').close();
    if (phone()) closeMobileMenu();
    const reading = container().classList.contains('mc-focusing');
    if (direct || !session()?.tasks.includes(task)) {
        const route = {grade:task.grade,series:model.seriesKey(task),view:matcenterRouteState().view};
        clearQuery();
        restoreMatcenterRoute(route);
        rememberMatcenterRoute();
    }
    if (reading && session()?.tasks.includes(task)) MatcenterSheets.goTo(session(),task);
    else reveal(task);
}

function submit() {
    const matches = session()?.tasks;
    if (matches?.length===1 && numeric.test(model.parseQuery($('searchInput').value).text)) {
        jump(matches[0],true);
    }
}

// Ranges do not split text nodes or modify the source used by KaTeX, printing and copying.
function highlightSoon() {
    if (!window.CSS?.highlights || highlighter) return;
    highlighter = requestAnimationFrame(()=>{
        highlighter = 0;
        const phrase = model.parseQuery($('searchInput').value).text;
        if (!phrase && !highlightTerms) return;
        highlightTerms = phrase;
        CSS.highlights.delete('mc-hit');
        if (!authToken || !phrase || numeric.test(phrase)) return;
        const words = new Set((phrase.match(/[а-яa-z]{2,}/g)||[]).map(model.stem));
        if (!words.size) return;
        const hits = new Highlight();
        for (const inner of container().querySelectorAll('.task-description-inner')) {
            const walker = document.createTreeWalker(inner,NodeFilter.SHOW_TEXT);
            for (let text; (text=walker.nextNode());) {
                if (text.parentElement.closest('.katex,math')) continue;
                for (const match of text.data.toLowerCase().replaceAll('ё','е').matchAll(/[а-яa-z]+/g)) {
                    if (!words.has(model.stem(match[0])) && !Array.from(words).some(w=>match[0].includes(w))) continue;
                    const range = new Range();
                    range.setStart(text,match.index);
                    range.setEnd(text,match.index+match[0].length);
                    hits.add(range);
                }
            }
        }
        CSS.highlights.set('mc-hit',hits);
    });
}

function reset() {
    preview?.close();
    boardRequest++;
    board?.reset();
    favorites.disconnect();
    countFavorites([]);
    clearUndo();
    $('mcNumbersPanel').close();
    $('mcNavigator').hidden = openMap.hidden = true;
    $('mcSeriesLinks').replaceChildren();
    delete $('mcSeriesLinks').dataset.signature;
    $('mcNumbers').replaceChildren();
    $('mcMapTitle').textContent = $('mcRange').textContent = '';
    $('mcSeriesSelect').replaceChildren();
    delete $('mcSeriesSelect').dataset.options;
    window.CSS?.highlights?.delete('mc-hit');
    series = []; mapTasks = []; current = drawn = indexedTasks = null;
    byKey.clear();
}

export default {init,layout,sync,schedule,reset,decorate,isFavorite,countFavorites,searchActions,changeUser,rememberChange,highlightSoon,submit,openBoard,closeBoard,numberPreview};
