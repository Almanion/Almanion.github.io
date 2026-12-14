// Track foreground visits to the subjects and services in the home directory.
(function (win, doc) {
    'use strict';
    const script = doc.currentScript;
    if (!script) return;
    const page = script.dataset.recentPage;
    const prefix = 'almanion.home.recent.v1:';
    const scopeKey = 'almanion.home.visitScope';
    const pendingKey = 'almanion.home.pendingVisits';
    const standalone = script.hasAttribute('data-recent-only');
    let scope;
    let accountKnown = false;
    let shown = false;
    try {
        scope = win.sessionStorage.getItem(scopeKey);
        // Standalone catalogs have no account runtime of their own.
        if (!scope && standalone) scope = win.localStorage.getItem(scopeKey);
    } catch (_) {}

    function key(owner, id) { return prefix + encodeURIComponent(owner) + ':' + id; }

    function pendingVisits() {
        try {
            const visits = JSON.parse(win.sessionStorage.getItem(pendingKey));
            return Array.isArray(visits) ? visits.filter(visit =>
                typeof visit?.id === 'string' && Number.isFinite(visit.time)).slice(0, 5) : [];
        } catch (_) { return []; }
    }

    // Separate keys keep simultaneous visits to different pages in different tabs.
    function store(owner, visit) {
        try {
            const entry = key(owner, visit.id);
            if (!(Number(win.localStorage.getItem(entry)) >= visit.time)) {
                win.localStorage.setItem(entry, String(visit.time));
            }
        } catch (_) { /* Storage is optional. */ }
    }

    function settle(owner) {
        for (const visit of pendingVisits()) store(owner, visit);
        try { win.sessionStorage.removeItem(pendingKey); } catch (_) {}
    }

    function setAccount(user) {
        accountKnown = true;
        scope = user?.uid && !user.isAnonymous ? 'user:' + user.uid : 'guest';
        try { win.sessionStorage.setItem(scopeKey, scope); } catch (_) {}
        try { win.localStorage.setItem(scopeKey, scope); } catch (_) {}
        settle(scope);
    }

    function arrive() {
        if (shown || !page || doc.prerendering || doc.visibilityState !== 'visible') return;
        shown = true;
        const visit = { id: page, time: performance.timeOrigin + performance.now() };
        if (accountKnown || standalone) {
            store(scope || 'guest', visit);
        } else {
            // On the first navigation in a tab the account can still be loading.
            // Keep the visit across Back or a reload until the identity is known.
            const visits = [visit, ...pendingVisits().filter(other => other.id !== page)].slice(0, 5);
            try { win.sessionStorage.setItem(pendingKey, JSON.stringify(visits)); } catch (_) {}
        }
    }

    win.AlmanionHomeRecents = {
        read(uid, ids) {
            const owner = uid ? 'user:' + uid : 'guest';
            const pending = owner === (scope || 'guest') ? pendingVisits() : [];
            try {
                return ids.map(id => ({
                    id, time: Math.max(Number(win.localStorage.getItem(key(owner, id))) || 0,
                        pending.find(visit => visit.id === id)?.time || 0)
                })).filter(visit => Number.isFinite(visit.time) && visit.time > 0)
                    .sort((a, b) => b.time - a.time).map(visit => visit.id);
            } catch (_) { return []; }
        },
        isVisitKey: storageKey => !storageKey || storageKey.startsWith(prefix)
    };
    win.addEventListener('almanion-account-ready', event => setAccount(event.detail?.user));
    const account = win.AlmanionAccount;
    if (account?.isReady?.() || account?.getUser?.()) setAccount(account.getUser());
    if (!page) return;

    win.addEventListener('pageshow', event => {
        if (event.persisted) shown = false;
        arrive();
    });
    doc.addEventListener('visibilitychange', () => {
        if (doc.visibilityState === 'hidden') settle(scope || 'guest');
        else arrive();
    });
    doc.addEventListener('prerenderingchange', arrive);
    win.addEventListener('pagehide', () => settle(scope || 'guest'));
    arrive();
}(window, document));

(function () {
    'use strict';

    if (document.currentScript?.hasAttribute('data-recent-only')) return;

    // Only public reading pages are eligible for speculative requests.
    const publicPages = new Set([
        'index.html', 'physics-8.html', 'physics.html', 'physics-10.html', 'physics-exam.html',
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
