import {bounds,render,straighten} from './74-paper.js?v=20261214-1';
import {onHold} from './70-hold.js?v=20261214-13';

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

export function ink(canvas,tools,initial,change,options) {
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
        hand(false);
        options.select(i);
        pen=i;
        choices.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===pen)));
        canvas.classList.toggle('mc-erasing',i===3);
    }
    ['Перо','Синее перо','Красное перо','Ластик'].forEach((label,i)=>{
        const b = tool(label,i===3?'eraser':'colour',()=>choose(i));
        if (i<3) {
            b.style.setProperty('--swatch','var('+colours[i]+')');
            b.title=label+' · Удерживайте для выбора толщины';
            onHold(b,()=>{ choose(i); options.pickWidth(i); });
        }
        choices.push(b);
    });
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
    let ratio=1, base, left=0, top=0, zoom=1, pan=false, grab;
    let snapTimer, snapAt, snapped, pointerType;
    const contacts=new Map();
    function paint() {
        cancelAnimationFrame(frame);
        frame=0;
        ctx.resetTransform();
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.setTransform(scale*ratio,0,0,scale*ratio,left*ratio,top*ratio);
        for (const line of lines) render(ctx,line,palette);
        if (stroke) render(ctx,snapped || stroke,palette);
    }
    function dirty() {
        if (!frame) frame=requestAnimationFrame(paint);
    }
    function viewMoved() {
        // Keep the grid attached to the paper while zooming and panning.
        const step=64*scale*2**Math.ceil(Math.log2(14/(64*scale)));
        canvas.style.setProperty('--step',step+'px');
        canvas.style.backgroundPosition=(left-step/2)+'px '+(top-step/2)+'px';
        options.onZoom(Math.round(100*zoom),zoom!==1 || !!grab || left!==base.left || top!==base.top);
        dirty();
    }
    function fit() {
        if (pointer!=null) return;
        const {width,height}=canvas.getBoundingClientRect();
        if (!width || !height) return;
        const box=bounds(lines);
        scale=width/1024;
        left=top=0;
        // Fit off-screen ink without including empty space between a
        // distant pan position and the original paper origin.
        if (box.left<0 || box.top<0 || box.right>1024 || box.bottom*scale>height) {
            scale=Math.min(scale,width/(box.right-box.left+24),height/(box.bottom-box.top+24));
            left=(width-(box.left+box.right)*scale)/2;
            top=(height-(box.top+box.bottom)*scale)/2;
        }
        base={scale,left,top};
        zoom=1;
        grab=null;
        viewMoved();
    }
    function resize() {
        const {width,height}=canvas.getBoundingClientRect();
        if (!width || !height) return;
        const style=getComputedStyle(canvas);
        palette=colours.map(v=>style.getPropertyValue(v).trim());
        ratio=Math.min(window.devicePixelRatio || 1,3);
        const w=Math.round(width*ratio), h=Math.round(height*ratio);
        if (!base || canvas.width!==w || canvas.height!==h) {
            finish();
            canvas.width=w;
            canvas.height=h;
            fit();
        }
        paint();
    }
    function transform(x,y,fromX,fromY,newZoom) {
        const old=scale;
        zoom=Math.min(8,Math.max(.25,newZoom));
        scale=base.scale*zoom;
        left=x-(fromX-left)*scale/old;
        top=y-(fromY-top)*scale/old;
        viewMoved();
    }
    function magnify(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2) {
        if (pointer==null && base) transform(x,y,x,y,zoom*factor);
    }
    function hand(value) {
        pan=value;
        canvas.classList.toggle('mc-panning',pan);
        options.onPan(pan);
    }
    function position(event,rect=canvas.getBoundingClientRect()) {
        return {x:event.clientX-rect.left,y:event.clientY-rect.top};
    }
    function gesture() {
        const [a,b]=contacts.values();
        if (!a) return null;
        if (!b) return a;
        return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(5,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    canvas.onwheel=e=>{
        if (!base || pointer!=null || !(options.expanded() || e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        const {x,y}=position(e);
        magnify(Math.exp(-Math.max(-180,Math.min(180,e.deltaY*(e.deltaMode===1?16:1)))*.0025),x,y);
    };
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
    function scheduleShape(x,y) {
        if (snapAt && Math.hypot(x-snapAt.x,y-snapAt.y)*scale<5) return;
        clearTimeout(snapTimer);
        snapAt={x,y};
        snapped=null;
        snapTimer=setTimeout(()=>{
            if (!stroke) return;
            snapped=straighten(stroke,scale);
            if (snapped) dirty();
        },480);
    }
    // At high zoom a single paper unit may cover several screen pixels.
    function coordinate(value) {
        return scale<=1 ? Math.round(value) : Math.round(value*100)/100;
    }
    function add(event) {
        const rect=canvas.getBoundingClientRect();
        const samples=event.getCoalescedEvents?.();
        for (const e of samples?.length ? samples : [event]) {
            const point=position(e,rect);
            const x=coordinate((Math.max(0,Math.min(rect.width,point.x))-left)/scale);
            const y=coordinate((Math.max(0,Math.min(rect.height,point.y))-top)/scale);
            if (stroke) {
                if (stroke.length>2 && Math.hypot(stroke.at(-2)-x,stroke.at(-1)-y)*scale<1) continue;
                stroke.push(x,y);
                scheduleShape(x,y);
            } else erase(x,y);
        }
        dirty();
    }
    function finish(cancel=false) {
        if (pointer==null) return;
        clearTimeout(snapTimer);
        pointer=pointerType=null;
        const old=saved;
        const next=stroke ? [...lines,snapped || stroke] : lines;
        stroke=snapAt=snapped=saved=null;
        if (cancel) {
            lines=old;
            dirty();
        } else commit(old,next);
    }
    function detect(e) {
        if (e.pointerType!=='pen') return;
        options.detectPen();
        if (pointerType==='touch' && options.ignoreFinger()) finish(true);
    }
    canvas.onpointerenter=detect;
    canvas.onpointerdown=e=>{
        if (!base || ![0,1,5].includes(e.button)) return;
        const touch=e.pointerType==='touch';
        detect(e);
        // A pen takes priority over an unfinished palm contact.
        if (e.pointerType==='pen' && options.ignoreFinger()) {
            contacts.clear();
            grab=null;
        }
        if (pointer!=null && (!touch || pointerType!=='touch')) return;
        e.preventDefault();
        canvas.focus({preventScroll:true});
        if (canvas.hasPointerCapture(e.pointerId) || e.isTrusted) canvas.setPointerCapture(e.pointerId);
        if (touch || pan || e.button===1) {
            contacts.set(e.pointerId,position(e));
            if (contacts.size>=2 || pan || e.button===1) {
                finish(true);
                grab=gesture();
                return;
            }
            if (options.ignoreFinger()) return;
        }
        if (grab || options.penOnly() && e.pointerType!=='pen') return;
        pointer=e.pointerId;
        pointerType=e.pointerType;
        eraser=null;
        saved=lines;
        stroke=pen===3 || e.button===5 ? null : [pen,Math.max(.01,Math.round(100*options.width(pen)/scale)/100)];
        add(e);
    };
    canvas.onpointermove=e=>{
        if (e.pointerType==='pen') detect(e);
        if (contacts.has(e.pointerId)) {
            contacts.set(e.pointerId,position(e));
            if (grab) {
                const next=gesture();
                transform(next.x,next.y,grab.x,grab.y,zoom*(next.d || 1)/(grab.d || 1));
                grab=next;
                return;
            }
        }
        if (e.pointerId===pointer) add(e);
    };
    function release(e) {
        if (contacts.delete(e.pointerId) && grab) {
            grab=gesture();
            if (!grab) viewMoved();
        }
        if (e.pointerId!==pointer) return;
        if (e.type==='pointerup') add(e);
        finish(e.type==='pointercancel');
    }
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release;
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onkeydown=e=>{
        if ((e.ctrlKey || e.metaKey) && (e.code==='KeyZ' || e.code==='KeyY')) {
            e.preventDefault();
            (e.shiftKey || e.code==='KeyY' ? redo : undo).click();
        } else if (['+','=','-','0'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            if (e.key==='0') fit();
            else magnify(e.key==='-' ? .8 : 1.25);
        }
    };
    const observer=new ResizeObserver(resize);
    observer.observe(canvas);
    const theme=new MutationObserver(resize);
    for (const node of [document.documentElement,document.body]) {
        theme.observe(node,{attributeFilter:['class','data-theme','style']});
    }
    choose(0);
    resize();
    update();
    return {
        fit, magnify, resize,
        togglePan() { hand(!pan); },
        reset() {
            finish(true);
            contacts.clear();
            before.length=after.length=0;
            lines=[];
            fit();
            update();
        },
        destroy() { finish(); observer.disconnect(); theme.disconnect(); cancelAnimationFrame(frame); }
    };
}
