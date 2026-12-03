(() => {
    'use strict';
    if (location.origin !== 'https://almanion.github.io' || window.top !== window) return;

    const { apiKey, database, appId, projectId } = document.currentScript.dataset;
    const ownerUid = '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
    const base = database + '/singleVisitDec03Repeat';
    const options = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
    const storagePrefix = 'almanion.visit.dec03.repeat.';
    const durationMs = 2000;
    const visible = () => document.visibilityState === 'visible' && !document.prerendering;

    function saved(name) {
        try { return sessionStorage.getItem(storagePrefix + name) === '1'; } catch (_) { return false; }
    }

    function remember(name) {
        try { sessionStorage.setItem(storagePrefix + name, '1'); } catch (_) {}
    }

    function foreground() {
        if (visible()) return Promise.resolve();
        return new Promise(resolve => {
            const ready = () => {
                if (!visible()) return;
                document.removeEventListener('visibilitychange', ready);
                document.removeEventListener('prerenderingchange', ready);
                resolve();
            };
            document.addEventListener('visibilitychange', ready);
            document.addEventListener('prerenderingchange', ready);
        });
    }

    async function observeAccount(changed) {
        if (!window.AlmanionAccount && window.AlmanionNoteRuntime) {
            await window.AlmanionNoteRuntime.ensure('account').catch(() => {});
        }
        const site = window.firebase?.apps?.find(app => app.name === '[DEFAULT]');
        if (typeof site?.auth === 'function') {
            const auth = site.auth();
            return auth.onAuthStateChanged(user => changed(auth, user));
        }
        // Standalone pages share the default account's persistence on this origin.
        const sdk = 'https://www.gstatic.com/firebasejs/12.18.0/';
        const [apps, accounts] = await Promise.all([import(sdk + 'firebase-app.js'), import(sdk + 'firebase-auth.js')]);
        const config = typeof firebaseConfig === 'undefined'
            ? { apiKey, appId, projectId, authDomain: projectId + '.firebaseapp.com' } : firebaseConfig;
        const app = apps.getApps().find(item => item.name === '[DEFAULT]') || apps.initializeApp(config);
        const auth = accounts.getAuth(app);
        return accounts.onAuthStateChanged(auth, user => changed(auth, user));
    }

    async function guestRequest(action, data) {
        const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=' + apiKey, {
            method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'origin',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
        });
        if (!response.ok) throw new Error('Guest identity unavailable');
        return response.json();
    }

    const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

    async function show(pixels) {
        const url = URL.createObjectURL(new Blob([pixels], { type: 'image/webp' }));
        const image = new Image();
        image.alt = '';
        image.setAttribute('aria-hidden', 'true');
        image.src = url;
        try { await image.decode(); } catch (_) { URL.revokeObjectURL(url); return; }
        image.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:contain!important;background:#111!important;pointer-events:none!important;z-index:2147483647!important';
        await foreground();
        requestAnimationFrame(() => {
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
            setTimeout(remove, durationMs);
        });
    }

    async function isOpen(lane) {
        if (saved(lane)) return false;
        const response = await fetch(base + '/' + lane + '/open.json', options);
        if (!response.ok) throw new Error('Display status unavailable');
        const open = await response.json() === true;
        if (!open) remember(lane);
        return open;
    }

    async function take(lane, auth, user) {
        // Wait for the primary account before using an in-memory guest.
        const guest = user ? null : await guestRequest('signUp', { returnSecureToken: true });
        try {
            const token = user ? await user.getIdToken() : guest.idToken;
            const uid = user ? user.uid : guest.localId;
            const query = '?auth=' + encodeURIComponent(token);
            const path = base + '/' + lane;
            const capsuleResponse = await fetch(path + '/capsule.json' + query, options);
            if (!capsuleResponse.ok) return;
            const capsule = await capsuleResponse.json();
            if (!capsule) { remember(lane); return; }

            await foreground();
            // The account could have changed during the download.
            if ((auth.currentUser?.uid || null) !== (user?.uid || null)) return;
            const target = path + '.json' + query + '&print=silent';
            const claim = await fetch(target, {
                ...options, method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ open: null, capsule: null, claim: uid })
            });
            if (!claim.ok) return;
            remember(lane);
            try {
                const secret = await fetch(path + '/key.json' + query, options);
                if (!secret.ok) return;
                const key = await crypto.subtle.importKey('raw', bytes(await secret.json()), 'AES-GCM', false, ['decrypt']);
                const pixels = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(capsule.iv) }, key, bytes(capsule.body));
                await show(pixels);
            } finally {
                await fetch(target, { ...options, method: 'DELETE', keepalive: true }).catch(() => {});
            }
        } finally {
            if (guest) await guestRequest('delete', { idToken: guest.idToken }).catch(() => {});
        }
    }

    async function start() {
        await foreground();
        const [ownerOpen, visitorOpen] = await Promise.all([isOpen('owner'), isOpen('visitor')]);
        if (!ownerOpen && !visitorOpen) return;

        const busy = new Set();
        await observeAccount((auth, user) => {
            const owner = user?.uid === ownerUid;
            if (owner) remember('owner-tab');
            if (!owner && (!user || user.isAnonymous) && saved('owner-tab')) return;
            const lane = owner ? 'owner' : 'visitor';
            if (!(owner ? ownerOpen : visitorOpen) || saved(lane) || busy.has(lane)) return;
            busy.add(lane);
            take(lane, auth, user).catch(() => {}).finally(() => busy.delete(lane));
        });
    }

    if (document.readyState === 'complete') start().catch(() => {});
    else document.addEventListener('DOMContentLoaded', () => start().catch(() => {}), { once: true });
})();
