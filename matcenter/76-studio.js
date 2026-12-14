import {download,png,fileName} from './74-paper.js?v=20261214-1';

const icons={
    expand:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
    shrink:'M10 4v6H4m16 0h-6V4m0 16v-6h6M4 14h6v6',
    adjust:'M3 8h4m4 0h10M3 16h10m4 0h4M7 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
    split:'M3 5h18v14H3zM10 5v14',stack:'M3 5h18v14H3zM3 11h18',
    hand:'M8 12V6a1.5 1.5 0 1 0-3 0v9m3-4V4a1.5 1.5 0 1 1 3 0v7m0-5a1.5 1.5 0 1 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v6l2-2c2-2 4 0 2 2l-4 5c-1 2-3 2-6 2a6 6 0 0 1-6-6',
    minus:'M5 12h14',plus:'M5 12h14m-7-7v14',down:'m6 9 6 6 6-6',close:'M6 6l12 12M6 18 18 6'
};
const colours=['--mc-ink','--mc-ink-blue','--mc-ink-red'];
const widths=[1.2,2.2,3.8,6,9];
let detected=false;
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
function update(b,name,icon) {
    b.setAttribute('aria-label',name);
    b.title=name;
    b.innerHTML=svg(icon);
}
export function action(name,icon,click) {
    const b=document.createElement('button');
    b.type='button';
    b.className='mc-pen-action';
    b.onclick=click;
    update(b,name,icon);
    return b;
}

function preferences(key) {
    let source;
    try { source=JSON.parse(safeGet(key)); } catch (_) { /* use defaults */ }
    return {
        paper:['grid','blank'].includes(source?.paper) ? source.paper : 'dots',
        input:['pen','all'].includes(source?.input) ? source.input : 'auto',
        side:source?.side!==false,
        widths:colours.map((_,i)=>widths.includes(source?.widths?.[i]) ? source.widths[i] : 2.2)
    };
}

export function studio(board,task,user) {
    const {root,meta}=board;
    const key='mc_board_prefs_v1_'+user;
    const prefs=preferences(key);
    const head=root.querySelector('.mc-board-head');
    const pad=root.querySelector('.mc-board-pad');
    const canvas=pad.querySelector('canvas');
    const panel=document.createElement('dialog');
    panel.className='mc-studio';
    panel.setAttribute('aria-label','Доска · № '+meta.number);
    const question=document.createElement('div');
    question.className='mc-question-text';
    question.id='mcStudioQuestion';
    question.textContent=task.description;
    question.tabIndex=0;
    function showOverflow() {
        const remaining=question.scrollHeight-question.scrollTop-question.clientHeight;
        question.classList.toggle('mc-more-text',remaining>3);
    }
    question.onscroll=showOverflow;
    const textSize=new ResizeObserver(showOverflow);
    textSize.observe(question);
    let slot, rendered=false, options, current=0;
    function save() { safeSet(key,JSON.stringify(prefs)); }
    function layout() {
        panel.classList.toggle('mc-side',prefs.side);
        update(split,prefs.side?'Условие сверху':'Условие слева',prefs.side?'stack':'split');
        toggle.setAttribute('aria-expanded',String(!question.hidden));
        split.hidden=question.hidden;
    }
    const split=action('Условие слева','split',()=>{
        prefs.side=!prefs.side;
        save();
        layout();
    });
    split.classList.add('mc-board-split');
    const toggle=action('Показать или свернуть условие','down',()=>{
        question.hidden=!question.hidden;
        layout();
    });
    toggle.classList.add('mc-topic');
    toggle.setAttribute('aria-controls',question.id);
    toggle.prepend(document.createTextNode('№ '+meta.number));
    const label=document.createElement('span');
    label.textContent='Условие';
    toggle.insertBefore(label,toggle.lastChild);
    head.prepend(toggle,split);
    function collapse(restore=true) {
        if (!slot) return;
        panel.close();
        question.remove();
        slot.replaceWith(root);
        slot=null;
        panel.remove();
        update(full,'Развернуть доску','expand');
        if (restore) {
            board.fit();
            board.ink.resize();
            full.focus({preventScroll:true});
        }
    }
    panel.oncancel=e=>{ e.preventDefault(); collapse(); };
    const full=action('Развернуть доску','expand',()=>{
        if (slot) return collapse();
        slot=document.createElement('div');
        slot.style.height=root.getBoundingClientRect().height+'px';
        slot.style.gridColumn='1 / -1';
        root.replaceWith(slot);
        panel.append(root);
        head.after(question);
        document.body.append(panel);
        update(full,'Свернуть доску','shrink');
        layout();
        panel.showModal();
        if (!rendered) {
            renderLatexInElement(question);
            rendered=true;
        }
        board.ink.resize();
        full.focus({preventScroll:true});
    });
    const output=action('Скачать рисунок в PNG','download',async()=>{
        const lines=board.lines;
        output.disabled=true;
        try {
            const blob=await png(lines);
            if (root.isConnected) download(blob,fileName(meta));
        } catch (_) {
            notice.textContent='Не удалось создать PNG. Повторите попытку.';
        } finally { output.disabled=!board.lines.length; }
    });
    const settings=action('Настроить доску','adjust',()=>configure(current));
    head.append(output,settings);
    full.classList.add('mc-ink-full');
    const notice=document.createElement('small');
    notice.className='mc-ink-note';
    notice.setAttribute('role','status');
    head.after(notice);
    const zoomBar=document.createElement('div');
    zoomBar.className='mc-zoom';
    const hand=action('Перемещать холст','hand',()=>board.ink.togglePan());
    const plus=action('Приблизить','plus',()=>board.ink.magnify(1.25));
    const minus=action('Отдалить','minus',()=>board.ink.magnify(.8));
    const fit=document.createElement('button');
    fit.type='button';
    fit.title='Показать весь рисунок';
    fit.setAttribute('aria-label',fit.title);
    fit.onclick=()=>board.ink.fit();
    zoomBar.append(hand,minus,fit,plus);
    // Chromium can send touchend without a click just after a pinch. Handle
    // a tap here once, but leave drags and multi-finger gestures alone.
    let tap;
    zoomBar.addEventListener('touchstart',e=>{
        tap=e.touches.length===1 ? e.touches[0] : null;
    },{passive:true});
    zoomBar.addEventListener('touchend',e=>{
        const start=tap;
        tap=null;
        const point=e.changedTouches[0];
        const button=e.target.closest('button');
        if (!button || !start || !e.cancelable || e.touches.length || start.identifier!==point.identifier ||
            Math.hypot(start.clientX-point.clientX,start.clientY-point.clientY)>9) return;
        e.preventDefault();
        button.click();
    },{passive:false});
    pad.append(zoomBar);
    function apply() {
        canvas.dataset.paper=prefs.paper;
        settings.classList.toggle('mc-pen-on',ignoreFinger());
        settings.title=ignoreFinger()?'Рисование стилусом · Настроить доску':'Настроить доску';
    }
    function ignoreFinger() {
        return prefs.input==='pen' || (prefs.input==='auto' && detected);
    }
    apply();
    function configure(i) {
        if (options?.open) return;
        const dialog=options=document.createElement('dialog');
        dialog.className='mc-pen-menu';
        dialog.setAttribute('aria-labelledby','mc-pen-title');
        dialog.innerHTML='<header><strong id="mc-pen-title">Доска</strong></header>';
        dialog.firstChild.append(action('Готово','close',()=>dialog.close()));
        const hint=document.createElement('p');
        function group(title,values,value,change) {
            const heading=document.createElement('strong');
            heading.textContent=title;
            const row=document.createElement('div');
            row.setAttribute('role','group');
            row.setAttribute('aria-label',title);
            function select(id) {
                for (const b of row.children) b.setAttribute('aria-pressed',String(b.value===id));
            }
            for (const [id,label] of Object.entries(values)) {
                const b=document.createElement('button');
                b.type='button';
                b.value=id;
                b.textContent=label;
                b.onclick=()=>{
                    select(id);
                    change(id);
                    save();
                    apply();
                };
                row.append(b);
            }
            select(String(value));
            dialog.append(heading,row);
            return row;
        }
        const sizes=group('Толщина пера',Object.fromEntries(widths.map((w,j)=>[j,w+' пкс'])),
            widths.indexOf(prefs.widths[i]),j=>{ prefs.widths[i]=widths[j]; });
        sizes.style.setProperty('--swatch','var('+colours[i]+')');
        for (const b of sizes.children) {
            b.setAttribute('aria-label',b.textContent);
            b.title=b.textContent;
            b.innerHTML='<span></span>';
            b.firstChild.style.height=widths[b.value]+'px';
        }
        group('Фон',{dots:'Точки',grid:'Клетка',blank:'Чистый'},prefs.paper,id=>{ prefs.paper=id; });
        function explain() {
            hint.textContent=prefs.input==='all'?'Рисуйте пальцем, мышью или стилусом.':
                prefs.input==='pen'?'Рисовать можно только распознанным стилусом. Если он не пишет, выберите «Все».':
                detected?'Стилус распознан. Касания пальцем больше не оставляют следов.':
                'Когда браузер распознает стилус, касания пальцем перестанут оставлять следы.';
        }
        group('Ввод',{auto:'Авто',pen:'Стилус',all:'Все'},prefs.input,id=>{ prefs.input=id; explain(); });
        explain();
        const guide=document.createElement('p');
        guide.textContent='Удерживайте цвет для выбора толщины. Задержите штрих в конце, чтобы выровнять отрезок или окружность. Двумя пальцами можно двигать и масштабировать холст.';
        dialog.append(hint,guide);
        dialog.onclose=()=>dialog.remove();
        dialog.onclick=e=>{
            if (e.target!==dialog) return;
            const r=dialog.getBoundingClientRect();
            if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
        };
        document.body.append(dialog);
        dialog.showModal();
    }

    return {
        fullscreenButton:full,
        expanded:()=>panel.open,
        detectPen() {
            if (detected) return;
            detected=true;
            apply();
        },
        penOnly:()=>prefs.input==='pen',
        ignoreFinger,
        pickWidth:configure,
        select(i) { if (i<3) current=i; },
        width:i=>prefs.widths[i],
        onZoom(value,moved) {
            fit.textContent=value+'%';
            zoomBar.classList.toggle('mc-moved',moved);
            plus.disabled=value>=800;
            minus.disabled=value<=25;
        },
        onPan(value) { hand.setAttribute('aria-pressed',String(value)); },
        sync() { output.disabled=!board.lines.length; },
        destroy() {
            textSize.disconnect();
            options?.close();
            collapse(false);
        }
    };
}
