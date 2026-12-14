// Each completed stroke is [colour, width, x0, y0, x1, y1, ...].
// Keep the original proportions when the board is resized or rotated.
const icons = {
    eraser:'M4 15a2 2 0 0 1 0-3l9-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L12 20H9zM8 8l9 8M12 20h9',
    undo:'M9 5l-6 6 6 6M4 11h10a7 7 0 0 1 7 7',
    redo:'M15 5l6 6-6 6M20 11H10a7 7 0 0 0-7 7',
    clear:'M4 6.5h16M9.5 3.5h5M6 6.5l.8 12a2 2 0 0 0 2 1.8h6.4a2 2 0 0 0 2-1.8l.8-12'
};
const colours = ['--mc-ink','--mc-ink-blue','--mc-ink-red'];

function nearby(line,x,y,distance) {
    for (let i=2;i<line.length;i+=2) {
        const a = line[i], b = line[i+1];
        const dx = (line[i+2] ?? a)-a, dy = (line[i+3] ?? b)-b;
        const t = Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy || 1)));
        if ((x-a-t*dx)**2 + (y-b-t*dy)**2 <= (distance+line[1]/2)**2) return true;
    }
    return false;
}

export function ink(canvas,tools,initial,change) {
    const ctx = canvas.getContext('2d');
    const before = [], after = [], choices = [];
    let lines = initial, pen = 0, pointer, stroke, saved, frame, scale, palette, eraser;
    function tool(label,icon,callback) {
        const b = document.createElement('button');
        b.type='button';
        b.title=label;
        b.setAttribute('aria-label',label);
        b.className='mc-ink-'+icon;
        const shape=icon==='colour' ? '<circle cx="12" cy="12" r="7.5" fill="currentColor" stroke="none"/>'+
            '<circle cx="12" cy="12" r="11" stroke-width="1.7"/>' : '<path d="'+icons[icon]+'"/>';
        b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+shape+'</svg>';
        b.onclick=callback;
        tools.append(b);
        return b;
    }
    function choose(i) {
        pen=i;
        choices.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===pen)));
        canvas.classList.toggle('mc-erasing',i===3);
    }
    ['Перо','Синее перо','Красное перо','Ластик'].forEach((label,i)=>{
        const b = tool(label,i===3?'eraser':'colour',()=>choose(i));
        if (i<3) b.style.setProperty('--swatch','var('+colours[i]+')');
        choices.push(b);
    });
    choose(0);
    const undo = tool('Отменить','undo',()=>history(before,after));
    const redo = tool('Повторить','redo',()=>history(after,before));
    const clear = tool('Очистить доску','clear',()=>{
        if (pointer!=null || !lines.length) return;
        commit(lines,[]);
    });
    function update() {
        undo.disabled=!before.length;
        redo.disabled=!after.length;
        clear.disabled=!lines.length;
        paint();
    }
    function history(from,to) {
        if (pointer!=null || !from.length) return;
        to.push(lines);
        lines=from.pop();
        update();
        change(lines);
    }
    function commit(old,next) {
        if (old===next) return;
        before.push(old);
        if (before.length>60) before.shift();
        after.length=0;
        lines=next;
        update();
        change(lines);
    }
    function render(line) {
        ctx.strokeStyle=palette[line[0]];
        ctx.lineWidth=line[1];
        ctx.beginPath();
        ctx.moveTo(line[2],line[3]);
        for (let i=4;i<line.length-2;i+=2) {
            ctx.quadraticCurveTo(line[i],line[i+1],(line[i]+line[i+2])/2,(line[i+1]+line[i+3])/2);
        }
        ctx.lineTo(line.at(-2)+0.01,line.at(-1));
        ctx.stroke();
    }
    function paint() {
        cancelAnimationFrame(frame);
        frame=0;
        ctx.clearRect(0,0,canvas.width/scale,canvas.height/scale);
        for (const line of lines) render(line);
        if (stroke) render(stroke);
    }
    function resize() {
        const {width,height}=canvas.getBoundingClientRect();
        if (!width || !height) return;
        const ratio=Math.min(window.devicePixelRatio || 1,3);
        canvas.width=Math.round(width*ratio);
        canvas.height=Math.round(height*ratio);
        const style=getComputedStyle(canvas);
        palette=colours.map(v=>style.getPropertyValue(v).trim());
        let bottom=1,right=1024;
        for (const line of lines) {
            for (let i=3;i<line.length;i+=2) {
                right=Math.max(right,line[i-1]);
                bottom=Math.max(bottom,line[i]);
            }
        }
        scale=Math.min(width/right,height/bottom);
        ctx.setTransform(scale*ratio,0,0,scale*ratio,0,0);
        ctx.lineCap=ctx.lineJoin='round';
        paint();
    }
    function erase(x,y) {
        // Interpolate quick passes so the eraser can't jump over a thin line.
        const [u,v]=eraser || [x,y];
        const steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)*scale/9));
        const remaining=lines.filter(line=>{
            for (let i=1;i<=steps;i++) {
                if (nearby(line,u+(x-u)*i/steps,v+(y-v)*i/steps,10/scale)) return false;
            }
            return true;
        });
        if (remaining.length!==lines.length) lines=remaining;
        eraser=[x,y];
    }
    function add(event) {
        const rect=canvas.getBoundingClientRect();
        if (!scale) return;
        const samples=event.getCoalescedEvents?.();
        for (const e of samples?.length ? samples : [event]) {
            const x=Math.round(Math.max(0,Math.min(rect.width,e.clientX-rect.left))/scale);
            const y=Math.round(Math.max(0,Math.min(rect.height,e.clientY-rect.top))/scale);
            if (stroke) {
                if (stroke.length>2 && Math.hypot(stroke.at(-2)-x,stroke.at(-1)-y)*scale<1) continue;
                stroke.push(x,y);
            } else erase(x,y);
        }
        if (!frame) frame=requestAnimationFrame(paint);
    }
    function finish() {
        if (pointer==null) return;
        pointer=null;
        const next=stroke ? [...lines,stroke] : lines;
        stroke=null;
        commit(saved,next);
        saved=null;
    }
    canvas.onpointerdown=e=>{
        if (pointer!=null || !scale || (e.button!==0 && e.button!==5)) return;
        e.preventDefault();
        canvas.focus({preventScroll:true});
        canvas.setPointerCapture(e.pointerId);
        pointer=e.pointerId;
        eraser=null;
        saved=lines;
        stroke=pen===3 || e.button===5 ? null : [pen,Math.max(1,Math.round(2.2/scale))];
        add(e);
    };
    canvas.onpointermove=e=>{ if (e.pointerId===pointer) add(e); };
    canvas.onpointerup=e=>{ if (e.pointerId===pointer) { add(e); finish(); } };
    canvas.onpointercancel=canvas.onlostpointercapture=e=>{ if (e.pointerId===pointer) finish(); };
    canvas.onkeydown=e=>{
        if ((e.ctrlKey || e.metaKey) && (e.code==='KeyZ' || e.code==='KeyY')) {
            e.preventDefault();
            (e.shiftKey || e.code==='KeyY' ? redo : undo).click();
        }
    };
    const observer=new ResizeObserver(resize);
    observer.observe(canvas);
    const theme=new MutationObserver(resize);
    for (const node of [document.documentElement,document.body]) {
        theme.observe(node,{attributeFilter:['class','data-theme','style']});
    }
    resize();
    update();
    return {
        reset() { pointer=null; stroke=saved=null; before.length=after.length=0; lines=[]; update(); },
        destroy() { finish(); observer.disconnect(); theme.disconnect(); cancelAnimationFrame(frame); }
    };
}
