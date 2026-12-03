(() => {
    'use strict';
    if (location.origin !== 'https://almanion.github.io' || window.top !== window) return;

    const { apiKey, database } = document.currentScript.dataset;
    const path = database + '/singleVisitDec03';
    const closed = 'almanion.visit.dec03.closed';
    try { if (sessionStorage.getItem(closed)) return; } catch (_) {}

    function rememberClosed() {
        try { sessionStorage.setItem(closed, '1'); } catch (_) {}
    }

    async function identityRequest(action, data) {
        const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=' + apiKey, {
            method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'origin',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
        });
        if (!response.ok) throw new Error('Identity unavailable');
        return response.json();
    }

    async function identity() {
        for (const app of window.firebase?.apps || []) {
            const user = app.auth?.().currentUser;
            if (user) return { uid: user.uid, token: await user.getIdToken() };
        }
        // An in-memory guest never changes the visitor's signed-in account.
        const user = await identityRequest('signUp', { returnSecureToken: true });
        return { uid: user.localId, token: user.idToken, temporary: true };
    }

    const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
    const visible = () => document.visibilityState === 'visible' && !document.prerendering;

    function whenVisible(callback) {
        if (visible()) { callback(); return; }
        const ready = () => {
            if (!visible()) return;
            document.removeEventListener('visibilitychange', ready);
            document.removeEventListener('prerenderingchange', ready);
            callback();
        };
        document.addEventListener('visibilitychange', ready);
        document.addEventListener('prerenderingchange', ready);
    }

    async function show(pixels) {
        const url = URL.createObjectURL(new Blob([pixels], { type: 'image/webp' }));
        const image = new Image();
        image.alt = '';
        image.setAttribute('aria-hidden', 'true');
        image.src = url;
        try { await image.decode(); } catch (_) { URL.revokeObjectURL(url); return; }
        image.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:contain!important;background:#111!important;pointer-events:none!important;z-index:2147483647!important';
        whenVisible(() => requestAnimationFrame(() => {
            if (!visible()) { URL.revokeObjectURL(url); return; }
            const remove = () => {
                image.remove();
                URL.revokeObjectURL(url);
                document.removeEventListener('visibilitychange', remove);
                window.removeEventListener('pagehide', remove);
            };
            document.addEventListener('visibilitychange', remove, { once: true });
            window.addEventListener('pagehide', remove, { once: true });
            (document.fullscreenElement || document.body).append(image);
            if (typeof image.showPopover === 'function') {
                image.setAttribute('popover', 'manual');
                try { image.showPopover(); } catch (_) {}
            }
            setTimeout(remove, 200);
        }));
    }

    async function take() {
        const options = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
        const offer = await fetch(path + '/capsule.json', options);
        if (!offer.ok) return;
        const capsule = await offer.json();
        if (!capsule) { rememberClosed(); return; }
        if (!visible()) return;
        const visitor = await identity();
        const auth = '?auth=' + encodeURIComponent(visitor.token);
        try {
            if (!visible()) return;
            // The server elects one claimant and erases the ciphertext atomically.
            const claim = await fetch(path + '.json' + auth + '&print=silent', {
                ...options, method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ capsule: null, claim: visitor.uid })
            });
            if (!claim.ok) return;
            rememberClosed();
            const secret = await fetch(path + '/key.json' + auth, options);
            if (!secret.ok) return;
            const key = await crypto.subtle.importKey('raw', bytes(await secret.json()), 'AES-GCM', false, ['decrypt']);
            const clear = await fetch(path + '.json' + auth + '&print=silent', { ...options, method: 'DELETE', keepalive: true });
            if (!clear.ok) return;
            const pixels = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(capsule.iv) }, key, bytes(capsule.body));
            await show(pixels);
        } finally {
            if (visitor.temporary) await identityRequest('delete', { idToken: visitor.token }).catch(() => {});
        }
    }

    whenVisible(() => take().catch(() => {}));
})();
