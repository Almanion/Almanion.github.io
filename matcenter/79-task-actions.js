const taskPanel = document.getElementById('mcTaskPanel');
const options = taskPanel.querySelector('.mc-task-options');
const panelTitle = document.getElementById('mcTaskTitle');
const phone = matchMedia('(max-width:768px)');
let panelOwner;

export function closeActions(owner) {
    if (!panelOwner || (owner && !owner.contains(panelOwner))) return;
    panelOwner = null;
    taskPanel.close();
    options.replaceChildren();
    panelTitle.textContent = '';
}

taskPanel.addEventListener('close', () => {
    if (!taskPanel.open) closeActions();
});
taskPanel.addEventListener('click', event => {
    if (event.target !== taskPanel) return;
    const r = taskPanel.getBoundingClientRect();
    if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) closeActions();
});
phone.addEventListener('change', () => closeActions());
window.addEventListener('resize', () => {
    if (taskPanel.open && !phone.matches) closeActions();
});

// Both layouts reuse the card's live permissions, hint state and bookmark.
export function showActions(card, more, task) {
    closeMatcenterStatusMenu();
    panelOwner = card;
    panelTitle.textContent = 'Задача № ' + card.dataset.number;
    options.replaceChildren();
    function option(label, run) {
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = label;
        item.addEventListener('click', () => {
            closeActions();
            if (!card.isConnected || !authToken) return;
            more.focus({preventScroll:true});
            run();
        });
        options.append(item);
        return item;
    }
    function row(selector) {
        const action = card.querySelector(selector);
        if (!action) return;
        const item = option(action.title, () => action.click());
        item.prepend(action.querySelector('svg').cloneNode(true));
        for (const attr of ['aria-pressed','aria-expanded','aria-controls','aria-haspopup']) {
            if (action.hasAttribute(attr)) item.setAttribute(attr,action.getAttribute(attr));
        }
    }
    row('.mc-save-task');
    row('.mc-task-hint-toggle');
    const link = option('Скопировать ссылку', async () => {
        const ok = await copySolvedShareText(matcenterTaskUrl(task));
        showPersonalSolvedNotice(ok ? 'Ссылка скопирована' : 'Не удалось скопировать ссылку');
    });
    link.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m10 13 4-4m-6 6-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4 2 2-2a4 4 0 0 0-6-6l-2 2" transform="translate(3 2)"/></svg>');
    row('.mc-task-hint-edit');
    taskPanel.showModal();
    if (!phone.matches) {
        const anchor = more.getBoundingClientRect();
        const {width,height} = taskPanel.getBoundingClientRect();
        const y = anchor.bottom + 6 + height <= innerHeight - 8 ? anchor.bottom + 6 : anchor.top - height - 6;
        taskPanel.style.setProperty('--menu-y', Math.max(8, y) + 'px');
        taskPanel.style.setProperty('--menu-x', Math.max(8, Math.min(innerWidth - width - 8, anchor.right - width)) + 'px');
    }
}
