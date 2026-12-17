const model = MatcenterWorkspaceModel;

// Keep only deliberate searches. Restoring a URL or changing a filter must
// never add somebody else's query to this device's history.
export function installHistory(input) {
    const box = input.parentElement;
    const menu = document.createElement('div');
    menu.id = 'mcRecentSearches';
    menu.hidden = true;
    menu.setAttribute('role','group');
    menu.setAttribute('aria-label','Недавние запросы');
    box.append(menu);
    input.setAttribute('aria-controls',menu.id);
    const limit = 5;
    let key, items = [], draft = '';

    function close() {
        menu.hidden = true;
        menu.replaceChildren();
    }

    function changeUser(next) {
        if (key === next) return;
        key = next;
        draft = '';
        items = [];
        close();
        if (!key) return;
        try {
            const data = JSON.parse(safeGet(key));
            if (Array.isArray(data)) items = data.filter(q=>typeof q === 'string' && q.trim() && q.length <= 200).slice(0,limit);
        } catch (_) { /* A damaged history does not affect live search. */ }
    }

    function save() {
        if (!key) return; // Password-only sessions use memory until logout.
        if (items.length) safeSet(key,JSON.stringify(items));
        else safeRemove(key);
    }

    function remember() {
        const q = draft;
        draft = '';
        if (!authToken || !q || q.length > 200) return;
        items = [q,...items.filter(item=>model.normalize(item) !== model.normalize(q))].slice(0,limit);
        save();
    }

    function action(label, run) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click',run);
        return b;
    }

    function show() {
        if (!authToken || input.value.trim()) return close();
        if (!menu.hidden) return;
        menu.hidden = false;
        if (items.length) {
            const head = document.createElement('div');
            head.className = 'mc-recent-head';
            const clear = action('Очистить',()=>{
                items = [];
                save();
                close();
                input.focus({preventScroll:true});
            });
            clear.setAttribute('aria-label','Очистить историю поиска');
            head.append('Недавние',clear);
            menu.append(head);
        }
        for (const q of items) {
            const row = document.createElement('div');
            const choice = action('',()=>{
                input.value = q;
                draft = q;
                remember();
                close();
                input.dispatchEvent(new Event('input',{bubbles:true}));
                input.blur();
            });
            choice.className = 'mc-recent-query';
            choice.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span></span>';
            choice.lastElementChild.textContent = q;
            const remove = action('×',()=>{
                items = items.filter(item=>item !== q);
                save();
                close();
                input.focus({preventScroll:true});
                show();
            });
            remove.setAttribute('aria-label','Удалить запрос «'+q+'»');
            row.append(choice,remove);
            menu.append(row);
        }
        const tip = document.createElement('small');
        tip.textContent = 'По номерам';
        const example = document.createElement('span');
        example.textContent = '250–270, 284';
        tip.append(example);
        menu.append(tip);
    }

    input.addEventListener('focus',show);
    input.addEventListener('click',show);
    input.addEventListener('input',event=>{
        draft = event.isTrusted ? input.value.trim() : '';
        if (input.value || !event.isTrusted) close();
        else show();
    });
    input.addEventListener('keydown',event=>{
        if (event.key === 'Enter' && !event.isComposing) {
            remember();
            close();
        }
    },true);
    input.addEventListener('blur',remember);
    window.addEventListener('pagehide',remember);
    document.addEventListener('pointerdown',event=>{
        if (!menu.hidden && !box.contains(event.target)) close();
    });
    box.addEventListener('focusout',event=>{
        if (!box.contains(event.relatedTarget)) close();
    });
    menu.addEventListener('mousedown',event=>event.preventDefault());
    box.addEventListener('keydown',event=>{
        if (menu.hidden || event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            input.focus();
            close();
        }
        if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
        const choices = [input,...menu.querySelectorAll('.mc-recent-query')];
        if (choices.length === 1) return;
        event.preventDefault();
        const i = choices.indexOf(event.target);
        choices[(i + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length].focus();
    });
    return {changeUser,close,reset:()=>changeUser(undefined)};
}

// Scroll the single-line preview to the actual DOM range. Reusing the
// typeset condition keeps formulas, selection and the printed source intact.
let shifted = new Set();
export function showMatches(root, phrase) {
    const highlights = window.CSS?.highlights;
    highlights?.delete('mc-hit');
    const hits = highlights && new Highlight();
    const offsets = new Map();
    const words = phrase && !model.numberRanges(phrase) && phrase.match(/[а-яa-z]+/g);
    if (words && root) {
        const stems = new Set(words.filter(w=>w.length >= 4).map(model.stem));
        for (const inner of root.querySelectorAll('.task-description-inner')) {
            const walker = document.createTreeWalker(inner,NodeFilter.SHOW_TEXT);
            let best, weight = 0;
            for (let text; (text=walker.nextNode());) {
                if (text.parentElement.closest('.katex,math')) continue;
                for (const match of text.data.toLowerCase().replaceAll('ё','е').matchAll(/[а-яa-z]+/g)) {
                    const word = match[0];
                    const term = words.find(w=>word === w || (w.length > 1 && word.includes(w)));
                    if (!term && !stems.has(model.stem(word))) continue;
                    const range = new Range();
                    range.setStart(text,match.index);
                    range.setEnd(text,match.index+word.length);
                    hits?.add(range);
                    const score = term?.length || word.length;
                    if (score > weight) { best = range; weight = score; }
                }
            }
            if (!best || !inner.closest('.task-card:not(.open)') || inner.scrollWidth <= inner.clientWidth) continue;
            const line = inner.getBoundingClientRect();
            const hit = best.getBoundingClientRect();
            const x = hit.left - line.left + inner.scrollLeft;
            if (line.width && x + hit.width > line.width - 18) {
                const context = Math.max(0, Math.min(line.width * .35, line.width - hit.width - 20));
                const max = inner.scrollWidth - inner.clientWidth;
                const start = Math.max(0,x-context);
                offsets.set(inner,{start,fade:start < max - 1});
            }
        }
        if (hits) highlights.set('mc-hit',hits);
    }
    for (const inner of shifted) {
        if (offsets.has(inner)) continue;
        inner.classList.remove('mc-hit-offset');
        inner.style.removeProperty('--mc-fade-end');
        inner.scrollLeft = 0;
    }
    for (const [inner,{start,fade}] of offsets) {
        inner.classList.add('mc-hit-offset');
        inner.style.setProperty('--mc-fade-end',fade ? '17px' : '0px');
        inner.scrollLeft = start;
    }
    shifted = new Set(offsets.keys());
}
