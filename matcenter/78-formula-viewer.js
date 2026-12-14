import {bindZoomButtons} from './70-hold.js?v=20261214-13';

// Zoom only the typeset copy. The task, its scroll position and page zoom stay intact.
export function showFormula(source) {
    const dialog = document.createElement('dialog');
    dialog.id = 'mcFormulaViewer';
    dialog.setAttribute('aria-labelledby','mcFormulaTitle');
    dialog.innerHTML = `
        <div class="mc-formula-bar">
            <strong id="mcFormulaTitle">Формула</strong>
            <button type="button" aria-label="Закрыть формулу" autofocus>
                <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>
            </button>
        </div>
        <div class="mc-formula-stage"></div>
        <div class="mc-formula-controls">
            <button type="button" aria-label="Уменьшить формулу"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
            <output aria-label="Масштаб"></output>
            <button type="button" aria-label="Увеличить формулу"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>
            <button type="button" aria-label="Вписать в экран" title="Вписать в экран">
                <svg viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M8 12h8"/></svg>
            </button>
        </div>`;
    const number = source.closest('[data-number]')?.dataset.number;
    if (number) dialog.querySelector('strong').append(' · № ' + number);
    const stage = dialog.querySelector('.mc-formula-stage');
    const output = dialog.querySelector('output');
    const [close, minus, plus, fit] = dialog.querySelectorAll('button');
    bindZoomButtons(dialog);
    const math = source.cloneNode(true);
    stage.append(math);
    document.body.append(dialog);
    dialog.showModal();

    const pointers = new Map();
    const limit = 6;
    let width, height, naturalWidth, naturalHeight, minimum, fitted, scale, x, y;
    function bound(offset, size, available) {
        return size <= available - 32 ? (available - size) / 2
            : Math.min(16, Math.max(available - size - 16, offset));
    }
    function draw() {
        x = bound(x, naturalWidth * scale, width);
        y = bound(y, naturalHeight * scale, height);
        math.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
        const label = Math.round(scale * 100) + '%';
        if (output.value !== label) output.value = label;
        minus.disabled = scale <= minimum;
        plus.disabled = scale >= limit;
    }
    function measure() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        naturalWidth = math.offsetWidth;
        naturalHeight = math.offsetHeight;
        if (!width || !height || !naturalWidth || !naturalHeight) return;
        fitted = Math.min(2, (width - 32) / naturalWidth, (height - 32) / naturalHeight);
        minimum = Math.min(.75, fitted);
        // Fit the whole expression when possible without shrinking the text.
        scale = Math.max(1, fitted);
        x = y = 16;
        draw();
    }
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    resize.observe(math);
    measure();

    // Keep the content under the fingers stationary as their distance changes.
    function gesture() {
        const [a, b = a] = pointers.values();
        return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.hypot(a.x-b.x,a.y-b.y)};
    }
    function zoom(value, from, to = from) {
        const next = Math.min(limit, Math.max(minimum, value));
        x = to.x - (from.x - x) * next / scale;
        y = to.y - (from.y - y) * next / scale;
        scale = next;
        draw();
    }
    function position(event) {
        const rect = stage.getBoundingClientRect();
        return {x:event.clientX - rect.left, y:event.clientY - rect.top};
    }
    stage.onpointerdown = event => {
        if (event.button !== 0 || pointers.size >= 2) return;
        stage.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, position(event));
    };
    stage.onpointermove = event => {
        if (!pointers.has(event.pointerId)) return;
        const from = gesture();
        pointers.set(event.pointerId, position(event));
        const to = gesture();
        zoom(from.distance > 0 ? scale * to.distance / from.distance : scale, from, to);
    };
    stage.onlostpointercapture = stage.onpointercancel = stage.onpointerup =
        event => pointers.delete(event.pointerId);
    const center = () => ({x:width/2, y:height/2});
    minus.onclick = () => zoom(scale / 1.25, center());
    plus.onclick = () => zoom(scale * 1.25, center());
    fit.onclick = () => zoom(fitted, center());
    close.onclick = () => dialog.close();
    dialog.onkeydown = event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        switch (event.key) {
            case '+': case '=': plus.click(); break;
            case '-': minus.click(); break;
            case '0': fit.click(); break;
            case 'ArrowRight': x -= 48; break;
            case 'ArrowLeft': x += 48; break;
            case 'ArrowUp': y += 48; break;
            case 'ArrowDown': y -= 48; break;
            default: return;
        }
        event.preventDefault();
        draw();
    };
    dialog.onclose = () => {
        resize.disconnect();
        dialog.remove();
    };
}
