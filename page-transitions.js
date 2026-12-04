(function () {
    'use strict';

    // Only public reading pages are eligible for speculative requests.
    const publicPages = new Set([
        'index.html', 'physics.html', 'physics-10.html', 'physics-exam.html',
        'chemistry.html', 'chemistry-10.html', 'math.html', 'geometry.html',
        'geometry-formulas.html', 'likbez.html', 'literature-10.html', 'russian-ege.html'
    ]);
    const directory = new URL('.', location.href);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function syncMotion(event) {
        let level;
        try { level = JSON.parse(localStorage.getItem('siteSettings') || '{}')?.animationLevel; }
        catch (_) { /* Storage is optional. */ }
        document.documentElement.dataset.pageMotion = level === 'medium' || level === 'off' ? level : 'max';
        const transition = event?.viewTransition;
        if (transition) {
            // The browser can skip a navigation snapshot, e.g. on an immediate Back.
            transition.ready?.catch(() => {});
            if (reducedMotion.matches || level === 'off') transition.skipTransition();
        }
    }

    for (const name of ['pageswap', 'pagereveal', 'pageshow', 'almanion-settings-changed', 'almanion-settings-applied']) {
        window.addEventListener(name, syncMotion);
    }
    window.addEventListener('storage', event => {
        if (!event.key || event.key === 'siteSettings') syncMotion();
    });
    syncMotion();

    if (!/^https?:$/.test(location.protocol)) return;
    const warmed = new Set();
    let pending;
    let timer;

    function cancel() {
        clearTimeout(timer);
        pending = null;
    }

    function warm(link) {
        const connection = navigator.connection;
        if (!navigator.onLine || connection?.saveData || /2g$/.test(connection?.effectiveType || '')) return;
        if (warmed.size >= 2 || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
        let url;
        try { url = new URL(link.href); } catch (_) { return; }
        const name = url.pathname.slice(directory.pathname.length) || 'index.html';
        if (url.origin !== directory.origin || !url.pathname.startsWith(directory.pathname) || !publicPages.has(name)) return;
        if (url.search || url.username || url.password || name === (location.pathname.split('/').pop() || 'index.html')) return;
        url.hash = '';
        if (warmed.has(url.href)) return;
        warmed.add(url.href);
        const hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.as = 'document';
        hint.href = url.href;
        document.head.appendChild(hint);
    }

    function schedule(event) {
        if (event.type === 'pointerover' && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        const link = event.target.closest?.('a[href]');
        if (!link || pending === link || (event.type === 'focusin' && !link.matches(':focus-visible'))) return;
        cancel();
        pending = link;
        timer = setTimeout(() => { pending = null; warm(link); }, 80);
    }

    function leave(event) {
        if (pending && !pending.contains(event.relatedTarget)) cancel();
    }

    document.addEventListener('pointerover', schedule);
    document.addEventListener('pointerout', leave);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', leave);
    window.addEventListener('pagehide', cancel);
}());

// Bind the drag to the same panel and dimmer that will finish the dismissal.
function bindSheetDismiss(surface, { getPanel, close, canStart = () => true, backdrop, maxWidth = 768, threshold = 60 }) {
    if (!surface) return;
    let drag = null;
    let frame = 0;
    let settling = null;

    function paint() {
        frame = 0;
        const { panel, dimmer, offset, travel } = drag;
        panel.style.translate = '0 ' + offset + 'px';
        if (dimmer) dimmer.style.opacity = String(Math.max(0, 1 - offset / travel));
    }

    function clear() {
        if (!drag) return;
        cancelAnimationFrame(frame);
        frame = 0;
        if (settling) { settling.onfinish = null; settling.cancel(); settling = null; }
        surface.removeEventListener('touchmove', move);
        const { panel, dimmer, scrim, background, watch, active } = drag;
        watch.disconnect();
        if (active) {
            panel.style.removeProperty('translate');
            if (scrim) {
                scrim.remove();
                surface.style.backgroundColor = background;
            } else if (dimmer) {
                dimmer.style.removeProperty('opacity');
                dimmer.style.removeProperty('transition');
            }
            // Commit the closed class before restoring the ordinary opening transition.
            if (panel.isConnected) void panel.offsetWidth;
            panel.style.removeProperty('transition');
        }
        drag = null;
    }

    function settle(dismiss) {
        surface.removeEventListener('touchmove', move);
        if (!drag?.active) { clear(); return; }
        if (frame) { cancelAnimationFrame(frame); paint(); }
        const { panel, dimmer, travel, offset } = drag;
        const end = dismiss ? travel : 0;
        const level = document.documentElement.dataset.pageMotion;
        function finish() {
            if (dismiss) close();
            clear();
        }
        if (level === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(end - offset) < 1) {
            finish(); return;
        }
        const duration = Math.min(level === 'medium' ? 150 : 260, 115 + Math.abs(end - offset) * .24);
        const timing = { duration, easing: 'cubic-bezier(.2,.72,.26,1)', fill: 'both' };
        settling = panel.animate([{ translate: '0 ' + offset + 'px' }, { translate: '0 ' + end + 'px' }], timing);
        if (dimmer) {
            dimmer.style.transition = 'opacity ' + duration + 'ms ' + timing.easing;
            dimmer.style.opacity = dismiss ? '0' : '1';
        }
        settling.onfinish = finish;
    }

    function move(event) {
        if (!drag || settling) return;
        const finger = event.touches[0];
        if (event.touches.length !== 1 || finger.identifier !== drag.id || !event.cancelable) {
            settle(false); return;
        }
        const dy = finger.clientY - drag.y;
        if (!drag.active) {
            const dx = Math.abs(finger.clientX - drag.x);
            if (dy < -4 || (dx > 6 && dx >= dy)) { clear(); return; }
            if (dy < 4) return;
            drag.travel = Math.max(1, document.documentElement.clientHeight - drag.panel.getBoundingClientRect().top);
            drag.active = true;
            drag.panel.style.transition = 'none';
            if (backdrop === surface) {
                // A separate layer fades the backdrop without fading the panel or repainting its contents.
                const scrim = document.createElement('div');
                scrim.style.cssText = 'position:absolute;inset:0;z-index:-1;pointer-events:none';
                scrim.style.backgroundColor = getComputedStyle(surface).backgroundColor;
                drag.background = surface.style.backgroundColor;
                surface.style.backgroundColor = 'transparent';
                surface.prepend(scrim);
                drag.scrim = drag.dimmer = scrim;
            } else if (backdrop) {
                drag.dimmer = backdrop;
                backdrop.style.transition = 'none';
            }
        }
        event.preventDefault();
        drag.offset = Math.min(drag.travel, Math.max(0, drag.base + dy));
        if (!frame) frame = requestAnimationFrame(paint);
    }

    surface.addEventListener('touchstart', event => {
        if (event.touches.length !== 1) { if (drag && !settling) settle(false); return; }
        const panel = getPanel();
        if (innerWidth > maxWidth || !panel || !panel.contains(event.target) || !canStart(event.target, panel)) return;
        if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        for (let el = event.target; el; el = el.parentElement) {
            if (el.scrollTop > 5) return;
            if (el === panel) break;
        }
        const finger = event.touches[0];
        if (settling && drag.panel === panel) {
            // Catch the sheet where it is on screen when the user grabs it again.
            drag.offset = parseFloat(getComputedStyle(panel).translate.split(' ')[1]) || 0;
            settling.onfinish = null;
            settling.cancel();
            settling = null;
            if (drag.dimmer) drag.dimmer.style.transition = 'none';
            paint();
        } else {
            clear();
            const watch = new MutationObserver(() => {
                if (drag && (panel !== getPanel() || panel.inert || !panel.getClientRects().length || surface.classList.contains('hidden'))) clear();
            });
            watch.observe(surface, { attributes: true, attributeFilter: ['class', 'hidden', 'inert'], childList: true });
            drag = { panel, watch, offset: 0 };
        }
        Object.assign(drag, { id: finger.identifier, x: finger.clientX, y: finger.clientY, base: drag.offset });
        surface.addEventListener('touchmove', move, { passive: false });
    }, { passive: true });
    surface.addEventListener('touchend', event => {
        if (!drag || settling) return;
        if (drag.active && event.cancelable) event.preventDefault();
        settle(drag.active && drag.offset > threshold);
    }, { passive: false });
    surface.addEventListener('touchcancel', () => { if (!settling) settle(false); }, { passive: true });
    window.addEventListener('pagehide', clear);
    window.addEventListener('orientationchange', clear);
    matchMedia('(max-width: ' + maxWidth + 'px)').addEventListener('change', clear);
}
