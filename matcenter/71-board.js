import {ink} from './72-ink.js?v=20261214-13';
import {studio,action} from './76-studio.js?v=20261214-13';
import {download,png,fileName} from './74-paper.js?v=20261214-1';
import * as db from './73-drawing-store.js?v=20261214-2';

const storageInfo=`
    <p class="mc-privacy">Рисунки хранятся только в этом браузере. Очистка данных сайта удалит их.</p>
    <div class="mc-board-limit">
        <span>Лимит памяти</span>
        <div class="mc-limit-control">
            <button type="button" aria-label="Уменьшить на 10 МБ">−10</button>
            <label class="mc-limit-entry">
                <input type="number" inputmode="numeric" enterkeyhint="done" min="1" step="1" required
                    autocomplete="off" aria-label="Лимит памяти в МБ">
                <span aria-hidden="true">МБ</span>
            </label>
            <button type="button" aria-label="Увеличить на 10 МБ">+10</button>
        </div>
        <small role="status"></small>
    </div>`;
const drafts = new Map();
let active, manager, pending=Promise.resolve(), owner, mode;

function size(n) {
    if (!n) return '0 КБ';
    return n<db.MB ? Math.ceil(n/1024)+' КБ' :
        (n/db.MB).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ';
}

function profile() {
    const next=personalSolvedUser?.uid ? 'user-'+personalSolvedUser.uid : 'guest';
    if (owner===next) return;
    reset();
    owner=next;
    mode=safeGet('mc_board_mode_'+owner);
}

function button(name,action) {
    const el=document.createElement('button');
    el.type='button';
    el.textContent=name;
    el.onclick=action;
    return el;
}

function status(board) {
    if (board!==active) return;
    board.studio?.sync();
    board.consent.hidden=['device','memory','paused'].includes(mode);
    board.label.textContent = board.error || (board.busy ? 'Сохранение…' :
        mode==='device' ? 'На устройстве · '+size(board.bytes) :
        mode==='memory' || mode==='paused' ? 'Не сохранять' : 'Настройки');
    board.label.classList.toggle('has-error',!!board.error);
}

function store(board,lines) {
    const {meta}=board;
    const user=owner;
    const text=lines.length ? JSON.stringify(lines) : '';
    board.bytes=db.bytes(text);
    board.lines=lines;
    board.error='';
    const draft={...meta,size:board.bytes,lines};
    drafts.set(meta.key,draft);
    const version=++board.version;
    if (mode!=='device') {
        board.busy=false;
        status(board);
        return;
    }
    board.busy=true;
    status(board);
    pending=pending.then(()=>db.write(user,meta,text)).then(()=>{
        if (owner===user && drafts.get(meta.key)===draft) drafts.delete(meta.key);
    }).catch(error=>{
        if (board.version!==version) return;
        draft.overLimit=error.message==='owner-limit';
        draft.error=board.error=draft.overLimit ? 'Лимит исчерпан · не сохранено' : 'Не сохранено · проверьте место в браузере';
    }).finally(()=>{
        if (board.version===version) {
            board.busy=false;
            status(board);
        }
    });
}

function limitChanged() {
    const draft=active && drafts.get(active.meta.key);
    if (mode==='device' && draft?.overLimit && draft.lines===active.lines) store(active,active.lines);
    active?.limit.sync();
    manager?.updateLimit();
}

window.addEventListener('storage',event=>{
    if (owner && event.key===db.limitKey(owner)) limitChanged();
});

function limitControl(root) {
    const user=owner;
    const control=root.querySelector('.mc-board-limit');
    const field=control.querySelector('input');
    const [less,more]=control.querySelectorAll('button');
    const message=control.querySelector('small');
    function resize() {
        field.style.width=(Math.max(field.value.length,2)+0.4)+'ch';
    }
    function sync() {
        const value=db.limitMB(user);
        field.value=String(value);
        resize();
        less.disabled=value<=1;
        more.disabled=!db.validLimit(value+10);
        message.textContent='';
    }
    function commit(value) {
        if (owner!==user) return;
        if (!db.validLimit(value)) {
            sync();
            message.textContent='Введите целое число от 1 МБ.';
        } else if (value===db.limitMB(user)) {
            sync();
        } else if (db.setLimitMB(user,value)) {
            limitChanged();
        } else {
            sync();
            message.textContent='Браузер не смог сохранить новый лимит.';
        }
    }
    less.onclick=()=>commit(Math.max(1,db.limitMB(user)-10));
    more.onclick=()=>commit(db.limitMB(user)+10);
    field.onfocus=()=>field.select();
    field.oninput=()=>{ resize(); message.textContent=''; };
    field.onchange=()=>commit(field.valueAsNumber);
    field.onkeydown=e=>{
        if (e.key==='Enter') { e.preventDefault(); field.blur(); }
    };
    sync();
    return {sync};
}

function setMode(value) {
    mode=value==='memory' && mode==='device' ? 'paused' : value;
    if (!safeSet('mc_board_mode_'+owner,mode)) {
        showPersonalSolvedNotice('Браузер не смог запомнить выбор. Он действует до перезагрузки.');
    }
    if (!active) return;
    if (mode==='device' && active.lines && drafts.has(active.meta.key)) store(active,active.lines);
    else status(active);
}

export async function open(card,task) {
    profile();
    close();
    const meta={key:MatcenterWorkspaceModel.identity(task),number:task.numberText || task.number,
        grade:getGradeTitle(task.grade),series:MatcenterWorkspaceModel.series(task)?.title || ''};
    const root=document.createElement('section');
    root.className='mc-board';
    root.setAttribute('aria-label','Доска для решения задачи '+meta.number);
    root.innerHTML='<div class="mc-board-head"><strong>Черновик</strong><button type="button" class="mc-board-label" aria-haspopup="dialog"></button></div>'+
        `<div class="mc-board-consent" role="group" aria-labelledby="mcSaveQuestion" hidden>
            <strong id="mcSaveQuestion">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13l3-8h12l3 8M6.5 16.5h.01m3.5 0h.01"/><rect x="3" y="13" width="18" height="7" rx="2"/></svg>
                Сохранять рисунки?
            </strong>
            ${storageInfo}
            <div class="mc-consent-actions"></div>
        </div>`+
        '<div class="mc-board-pad"><div class="mc-board-tools" role="group" aria-label="Инструменты рисования"></div>'+
        '<canvas tabindex="0" aria-label="Доска для рисования"></canvas></div>';
    const canvas=root.querySelector('canvas');
    const tools=root.querySelector('.mc-board-tools');
    const consent=root.querySelector('.mc-board-consent');
    const label=root.querySelector('.mc-board-label');
    label.title='Управление рисунками';
    label.onclick=manage;
    const save=button('Сохранять',()=>setMode('device'));
    save.setAttribute('aria-label','Сохранять на устройстве');
    const temporary=button('Не сохранять',()=>setMode('memory'));
    temporary.title='При перезагрузке страницы новые штрихи исчезнут';
    consent.querySelector('.mc-consent-actions').append(save,temporary);
    root.addEventListener('click',e=>e.stopPropagation());
    const board=active={meta,root,label,consent,limit:limitControl(consent),version:0,bytes:0};
    card.append(root);
    status(board);
    const header=card.parentElement.querySelector('.mc-sheet-head.mc-focused');
    function fit() {
        if (board.studio?.expanded()) return;
        const top=header?.getBoundingClientRect().top || 0;
        const inset=parseFloat(getComputedStyle(header || card).scrollMarginTop) || 0;
        const offset=Math.max(inset,Math.min(top+window.scrollY,210));
        const space=window.innerHeight-(canvas.getBoundingClientRect().top-top)-offset-32;
        canvas.style.height=Math.max(275,Math.min(1100,Math.floor(space)))+'px';
    }
    board.observer=new ResizeObserver(fit);
    board.fit=fit;
    board.observer.observe(card);
    if (header) board.observer.observe(header);
    window.addEventListener('resize',fit);
    fit();
    const user=owner;
    let lines=[];
    if (mode==='device') await pending;
    if (active!==board) return;
    const draft=drafts.get(meta.key);
    if (draft) {
        lines=draft.lines;
        if (mode==='device') board.error=draft.error || 'Изменения только в памяти';
    }
    else if (mode==='device' || mode==='paused') {
        try {
            lines=await db.load(user,meta.key);
        } catch (_) {
            if (active!==board) return;
            // Do not overwrite a saved drawing that could not be read.
            mode='memory';
            board.error='Хранилище недоступно · без сохранения';
        }
    }
    if (active!==board) return;
    board.lines=lines;
    board.bytes=lines.length ? db.bytes(JSON.stringify(lines)) : 0;
    board.studio=studio(board,task,user);
    board.ink=ink(canvas,tools,lines,next=>store(board,next),board.studio);
    tools.append(board.studio.fullscreenButton);
    fit();
    status(board);
}

export function close() {
    if (!active) return;
    active.ink?.destroy();
    active.studio?.destroy();
    active.observer.disconnect();
    window.removeEventListener('resize',active.fit);
    active.root.remove();
    active=null;
}

export function reset() {
    close();
    manager?.close();
    manager=null;
    drafts.clear();
    owner=mode=null;
}

export function manage() {
    profile();
    if (manager?.open) return;
    window.closeSettingsModal?.();
    const dialog=manager=document.createElement('dialog');
    dialog.id='mcBoardManager';
    dialog.setAttribute('aria-labelledby','mcBoardTitle');
    dialog.innerHTML='<div class="mc-board-title"><h2 id="mcBoardTitle">Рисунки на устройстве</h2><button type="button" aria-label="Закрыть">×</button></div>'+
        storageInfo+'<label><input type="checkbox"> Сохранять рисунки в этом браузере</label>'+
        '<p class="mc-board-info"></p><strong role="status"></strong><div class="mc-board-list"></div>';
    const user=owner;
    const toggle=dialog.querySelector('input[type="checkbox"]');
    const limit=limitControl(dialog);
    dialog.updateLimit=()=>{ limit.sync(); refresh(); };
    const info=dialog.querySelector('.mc-board-info');
    const usage=dialog.querySelector('strong');
    const list=dialog.querySelector('.mc-board-list');
    const all=button('Скачать все в ZIP');
    all.hidden=true;
    all.className='mc-zip';
    list.before(all);
    async function encode(row) {
        if (manager!==dialog || user!==owner || !dialog.open) throw Error('cancelled');
        const lines=row.lines?.length ? row.lines : await db.load(user,row.key);
        return {name:fileName(row),blob:await png(lines)};
    }
    async function exportRows(rows,target) {
        target.disabled=true;
        const batch=target===all;
        try {
            let result;
            if (batch) {
                const {archive}=await import('./77-drawing-zip.js?v=20261214-1');
                result={name:'Матцентр — рисунки.zip',blob:await archive(rows,(row,i)=>{
                    all.textContent='Подготовка '+(i+1)+' из '+rows.length;
                    return encode(row);
                })};
            } else result=await encode(rows[0]);
            if (dialog.open && manager===dialog && user===owner) download(result.blob,result.name);
        } catch (_) {
            info.textContent='Не удалось скачать рисунки. Повторите попытку.';
        } finally {
            target.disabled=false;
            if (batch) all.textContent='Скачать все в ZIP';
        }
    }
    dialog.querySelector('button').onclick=()=>dialog.close();
    toggle.checked=mode==='device';
    toggle.onchange=()=>{
        setMode(toggle.checked ? 'device' : 'memory');
        refresh();
    };
    let request=0;
    async function refresh() {
        const id=++request;
        info.textContent=toggle.checked ? 'Сохраняются изменения на открытой доске. Здесь можно удалить рисунок целиком.' :
            'Новые изменения исчезнут при перезагрузке. Ранее сохранённые рисунки останутся на устройстве.';
        usage.textContent='Подсчёт…';
        await pending;
        if (manager!==dialog || request!==id) return;
        let records=[];
        try {
            records=await db.list(user);
            if (manager!==dialog || request!==id) return;
            const used=db.total(records);
            const budget=db.limitMB(user);
            usage.textContent='Занято '+size(used)+' из '+budget+' МБ';
            if (used>budget*db.MB) {
                info.textContent='Сохранённые рисунки останутся. Для новых увеличьте лимит или освободите место.';
            }
        } catch (_) {
            usage.textContent='Хранилище браузера недоступно';
        }
        if (manager!==dialog || request!==id) return;
        const items=new Map(records.sort((a,b)=>b.updated-a.updated).map(row=>[row.key,row]));
        for (const [key,draft] of drafts) {
            if (draft.size || items.has(key)) items.set(key,{...draft,temporary:true});
        }
        all.hidden=items.size<2;
        all.onclick=()=>exportRows([...items.values()],all);
        list.replaceChildren();
        if (!items.size) list.textContent='Рисунков пока нет';
        for (const row of items.values()) {
            const item=document.createElement('div');
            const title=document.createElement('span');
            title.textContent='№ '+row.number+' · '+row.grade;
            const subtitle=document.createElement('small');
            subtitle.textContent=[row.series,size(row.size),row.temporary?'Есть несохранённые изменения':''].filter(Boolean).join(' · ');
            title.append(subtitle);
            const output=action('Скачать рисунок № '+row.number+' в PNG','download',()=>exportRows([row],output));
            const remove=button('Удалить',()=>{
                const cancel=button('Отмена',()=>{ item.replaceChildren(title,output,remove); remove.focus(); });
                const yes=button('Удалить навсегда',async()=>{
                    if (manager!==dialog || user!==owner) return;
                    yes.disabled=cancel.disabled=true;
                    try {
                        if (records.some(r=>r.key===row.key)) {
                            const deletion=pending.then(()=>db.write(user,row,''));
                            pending=deletion.catch(()=>{});
                            await deletion;
                        }
                        if (user!==owner) return;
                        drafts.delete(row.key);
                        if (active?.meta.key===row.key) {
                            active.ink?.reset();
                            active.lines=[];
                            active.bytes=0;
                            active.error='';
                            status(active);
                        }
                        refresh();
                    } catch (_) {
                        usage.textContent='Не удалось удалить рисунок';
                        yes.disabled=cancel.disabled=false;
                    }
                });
                item.replaceChildren(title,cancel,yes);
                cancel.focus();
            });
            remove.setAttribute('aria-label','Удалить рисунок № '+row.number);
            item.append(title,output,remove);
            list.append(item);
        }
    }
    dialog.onclose=()=>{
        dialog.remove();
        if (manager===dialog) manager=null;
    };
    document.body.append(dialog);
    dialog.showModal();
    refresh();
}
