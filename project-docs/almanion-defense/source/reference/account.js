// ============================================
// АККАУНТ + СИНХРОНИЗАЦИЯ ПРОГРЕССА (Firebase Auth)
// ============================================
//
// Самодостаточный модуль: добавляет в шапку меню маленькую кнопку-иконку входа,
// окно входа и синхронизирует прогресс «Проверки знаний»
// (ключи localStorage `kc_fsrs_*`) в Realtime Database под `kc/<uid>`.
// Требует, чтобы на странице были подключены firebase-app/-auth/-database (compat)
// и firebase-config.js. Без них модуль молча выключается.

(function () {
    'use strict';

    if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') return;
    if (typeof firebase.auth !== 'function' || typeof firebase.database !== 'function') return;
    try { if (!firebase.apps.length) firebase.initializeApp(firebaseConfig); } catch (_) {}

    let auth, db;
    try { auth = firebase.auth(); db = firebase.database(); } catch (err) {
        console.error('Almanion account: Firebase Auth is unavailable.', err);
        return;
    }

    const KC_PREFIX = 'kc_fsrs_';
    const kcStorage = window.AlmanionKCStorage || null;
    const sGet = window.safeStorageGet || function (k) { try { return localStorage.getItem(k); } catch (_) { return null; } };
    const sSet = window.safeStorageSet || function (k, v) { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } };
    const sRemove = window.safeStorageRemove || function (k) { try { localStorage.removeItem(k); } catch (_) {} };

    let user = null;
    let kcRef = null;
    let kcStore = null;
    let settingsStore = null;
    let settingsSyncUid = null;
    let applyingRemote = false;
    let authBusy = false;
    let authBusyTarget = '';
    let authStateKnown = false;
    let persistenceReady = false;
    let persistenceMode = 'local';
    let persistenceFailure = false;
    let syncGeneration = 0;
    let popupAttemptId = 0;
    let homeAccessGeneration = 0;
    let homeRolesRef = null;
    let homeRolesHandler = null;
    const reviewPaths = { notes: 'noteReviewInbox', art: 'homeArt/submissions', reports: 'noteErrorReports' };
    const reviewWatches = new Map();
    const reviewSources = {};
    const readReviews = new Map();
    let reviewOwnerUid = '';
    let reviewPanel = null;
    let reviewAssets = null;
    let reviewCount = 0;
    let notificationUid = '';
    let forecastAssets, forecastWatch, forecastPresenceOff, marketNoticeFeed;
    let forecastParticipant = false, forecastPresenceKnown = false;
    const isForecastPage = () => document.body?.classList.contains('forecast-page');
    const appleEnabled = typeof appleAuthEnabled !== 'undefined' && appleAuthEnabled === true
        && typeof firebase.auth.OAuthProvider === 'function';

    // Явно закрепляем сессию за устройством. По умолчанию Firebase также использует
    // LOCAL, но явная настройка защищает от унаследованного SESSION/NONE между
    // вкладками. Запускаем её заранее, чтобы Google popup открывался прямо из клика
    // пользователя и не блокировался браузером после асинхронного ожидания.
    try { auth.useDeviceLanguage(); } catch (_) {}
    const persistencePromise = auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
        .catch(function (err) {
            console.warn('Almanion account: persistent session is unavailable.', err);
            persistenceMode = 'session';
            return auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
        })
        .catch(function (err) {
            console.warn('Almanion account: tab session is unavailable.', err);
            persistenceMode = 'memory';
            return auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
        })
        .then(function () { persistenceReady = true; })
        .catch(function (err) {
            persistenceFailure = true;
            console.warn('Almanion account: authentication storage is unavailable.', err);
        })
        .finally(updateAuthControls);

    // ---------- Иконки ----------
    const IC_USER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    // Resolve relative to this script so the menu also works from /watch and file://.
    const profileUrl = new URL('profile.html', document.currentScript?.src || document.baseURI).href;
    const reviewInboxUrl = new URL('admin.html#reviews', profileUrl).href;
    // Each symbol uses the same 24-unit canvas, including on the 29px home button.
    const avatarIcons = {
        initial: ['Буква', ''],
        compass: ['Компас',
            '<circle cx="12" cy="12" r="9.6"/><path stroke-width="1.45" d="M12 2.7v1.9m0 14.8v1.9M2.7 12h1.9m14.8 0h1.9"/>' +
            '<path class="avatar-tint" stroke-width="1.35" d="m17.1 6.9-2.9 7.3-7.3 2.9 2.9-7.3Z"/>' +
            '<path class="avatar-ink" d="m17.1 6.9-2.9 7.3-4.4-4.4Z"/>'],
        moon: ['Месяц',
            '<path class="avatar-tint" d="M10.7 2.9a7.8 7.8 0 0 0 10.4 10.4A9.2 9.2 0 1 1 10.7 2.9Z"/>' +
            '<path class="avatar-ink" d="M17.3 2q.6 3.7 4.2 4.2-3.6.6-4.2 4.3-.6-3.7-4.2-4.3Q16.7 5.7 17.3 2Z"/>' +
            '<path opacity=".6" stroke-width="1.35" d="M6.3 13.7a5.9 5.9 0 0 0 3.8 4"/>'],
        sixseven: ['67',
            '<path stroke-width="2.65" d="M9.3 5.3H7.6C4.3 5.3 3 7.4 3 10.1V15a3.75 3.75 0 1 0 3.75-3.75H3M13 5.3h8l-5.8 13.4"/>' +
            '<path stroke-width="1.7" d="M13 5.7v2.1"/>'],
        bolt: ['Молния',
            '<path class="avatar-ink" d="M14.4 2.1c.6-.6 1.5-.1 1.3.7l-2 6.7h5.5c.8 0 1.1.9.6 1.5L9.1 22c-.6.6-1.6.1-1.3-.8l2.4-7H4.7c-.8 0-1.2-.9-.6-1.5Z"/>' +
            '<path class="avatar-cut" opacity=".32" d="M12 11.6h6L9.6 20l4.7-6.7H10Z"/>' +
            '<path opacity=".72" d="m4.2 7.8 3.6-3.6m8.6 15.6 3.4-3.5"/>'],
        orbit: ['Орбита',
            '<g transform="rotate(-29 12 12)"><circle class="avatar-tint" cx="12" cy="12" r="7"/>' +
            '<path d="M5.5 9.6c-2.4.6-4 1.5-4 2.5 0 1.8 4.7 3.2 10.5 3.2s10.5-1.4 10.5-3.2c0-1-1.6-1.9-4-2.5"/>' +
            '<path stroke-width="1.35" opacity=".65" d="M8.2 10a4.3 4.3 0 0 1 4.5-2.2"/></g>' +
            '<circle class="avatar-ink" cx="5.1" cy="4.3" r="1.55"/>'],
        // Broad planes follow the brow, nose, jaw and ear of the three-quarter reference.
        moai: ['Моаи',
            '<path class="avatar-ink" opacity=".8" d="M9.1 1.7c1.7-1 6-.9 7.7-.2 1.3.6 1.5 3 1.9 5.2.9 4.6 2 8.6 1.5 13.2-.3 2.6-2.3 3.2-5.1 3.1l-6.5-.6c-2.1-.3-2.8-1.6-2.9-3.4l-.6-2.5.8-2.1c-1.9-.3-2.2-.8-1.1-2.2l1.9-1.7 1.6-3.9C7 6.1 6.7 5.9 7.5 4.4Z"/>' +
            '<path class="avatar-ink" d="M7.1 5.5c1.2-4.2 3.5-4.8 7.8-4.4L16 6Q10 4.9 7.1 5.5Zm-2.8 7.6L11 7.3l-1.3 4.6 2.6 1.9Zm1 3.3 6.6-1.1 1.1 2.2Z"/>' +
            '<g class="avatar-cut" opacity=".8"><path d="M7.1 5.5c2.5-.7 5.7-.2 8.3.7l-4.3 1.5-3.2-.4.4-.7Q7 6.1 7.1 5.5Zm-2.8 7.6 8.1.7c-1.3 1.3-3.5 1.8-7 1.9l.5-1.3q-1.7-.3-1.6-1.3Z"/>' +
            '<path opacity=".52" d="M5.1 16.5q3.7-.8 6.7 1-1.4 2.3-6 2.2Zm10.5-2.4q2.6.1 3.4-1.1l-.5 3.9-2-1.1Z"/>' +
            '<path opacity=".28" d="M14.9 1.1q2.4.1 2.9 1.9l1.7 8.5c2.6 12 0 12.7-11 10.8l-1.8-.9c11.8.9 10.4-2.5 10.2-7.5Z"/></g>'],
        book: ['Книга',
            '<path class="avatar-tint" d="M12 6.4Q8 3.5 2.4 5.1v13.1q5.3-1.5 9.6 1.5 4.3-3 9.6-1.5V5.1Q16 3.5 12 6.4Zm0 0v13.3"/>' +
            '<path stroke-width="1.45" d="M5.5 9q1.6-.1 3.4.6m-3.4 3q1.6-.1 3.4.6"/>' +
            '<path class="avatar-ink" d="M15.2 5q1.7-.7 3.6-.5v7l-1.8-1.3-1.8 1.8Z"/>'],
        peak: ['Горы',
            '<path class="avatar-ink" opacity=".38" d="m11 19 5.7-9.2 5.4 9.2Z"/><path d="m13.6 14.6 3-4.9 5.5 9.4H1.9L9.4 5.5l7.5 13.6"/>' +
            '<path class="avatar-ink" d="m2 19 4.6-8.5 2.3 2.2 2-1.7 2.5 1.9L17 19Z"/><circle class="avatar-ink" cx="17.8" cy="4.9" r="2.2"/>'],
        spark: ['Искра',
            '<path class="avatar-tint" d="M9.7 3Q10.9 10.5 17 12q-6.1 1.4-7.3 9-1.1-7.6-7.4-9Q8.6 10.5 9.7 3Z"/>' +
            '<path class="avatar-ink" d="M9.7 4q.8 6.3 6.8 8H9.7v8q-.9-6.4-6.7-8h6.7ZM19 2q.4 3.2 3.5 3.6-3.1.4-3.5 3.6-.5-3.2-3.6-3.6Q18.6 5.2 19 2Zm.1 13q.4 2.9 3.2 3.3-2.8.4-3.2 3.3-.4-2.9-3.2-3.3 2.8-.4 3.2-3.3Z"/>'],
        zed: ['Z', '<path class="avatar-ink" d="M5 4h16l-.6 3.2L9.1 16.6h11.3L19 20H2.9l.7-3.1 11.3-9.5H3.6Z"/>'],
        fox: ['Лис',
            '<path class="avatar-tint" d="m2.8 3.6 6.6 3.1q2.6-.8 5.2 0l6.6-3.1-1.7 8.1 1 2.2-8.5 6.6-8.5-6.6 1-2.2Z"/>' +
            '<path class="avatar-ink" d="M3.3 4.2 9 7 5 10.7Zm17.4 0L15 7l4 3.7ZM7.1 10.8q3.1.3 3.2 2.8-2.9-.2-3.2-2.8Zm9.8 0q-3.1.3-3.2 2.8 2.9-.2 3.2-2.8ZM9.9 15.6q2.1-.6 4.2 0L12 18.5Z"/>' +
            '<path d="M4 13.1q1.6-.6 3.2.9m12.8-.9q-1.6-.6-3.2.9" stroke-width="1.25"/>'],
        jelly: ['Медуза',
            '<path class="avatar-tint" d="M3 11.3a9 8.5 0 0 1 18 0q-2.2 2.9-4.5.3-2.3 2.6-4.5 0-2.2 2.6-4.5 0-2.3 2.6-4.5-.3Z"/>' +
            '<path stroke-width="1.45" d="M6.9 8.9Q7.8 6.4 10.5 6"/>' +
            '<path d="M6.9 15.2c1.7 2-2.4 3.3-.4 5.1m5.4-5c1.9 2.2-2.5 4.3-.2 6.3m5.2-6.4c1.9 2-2.1 3.3 0 5.1"/>'],
        notfound: ['404',
            '<path stroke-width="1.95" d="m5.3 6.8-3.9 7.3h5.9m-1.5-3.5v6.6m14.7-10.4-3.9 7.3h5.9M21 10.6v6.6"/>' +
            '<rect x="9.5" y="6.8" width="5.1" height="10.4" rx="2.3" stroke-width="1.95"/>'],
        pixelcat: ['Пиксельный кот',
            '<path class="avatar-ink" fill-rule="evenodd" d="M2 4h4v2h2v2h8V6h2V4h4v13h-2v2h-3v2H7v-2H4v-2H2Zm4 7v4h3v-4Zm9 0v4h3v-4Zm-5 5v1h1v1h2v-1h1v-1Z"/>' +
            '<path class="avatar-cut" opacity=".65" d="M4 6h2v2h2v1H4Zm16 0h-2v2h-2v1h4Z"/>']
    };
    // Retired marks still appear on saved profiles and in the leaderboard.
    const legacyAvatarIcons = {
        afk: ['AFK',
            '<path stroke-width="2.05" d="M1.5 17.5 4 6.7h.6l2.6 10.8M2.4 14h3.8M10.1 17.5V6.7h4.4m-4.4 4.9h3.6m3.9-4.9v10.8m4.8-10.8-4.8 5.4 4.8 5.4"/>'],
        goose: ['Гусь',
            '<path class="avatar-tint" d="M18.5 6.3a3.4 3.4 0 0 0-6.8 0v5.1C8 10.2 5 10.9 2.4 8.7l.5 4.7A8.3 7.5 0 0 0 11 20h2.5c4.5 0 6.1-3.6 4.1-7.5L16 9l2.4-.5 3.5-.3Z"/>' +
            '<path d="M6.5 14.1q1.9 2.4 6.3 2" stroke-width="1.55"/><circle class="avatar-ink" cx="15.3" cy="6.1" r="1.1"/>'],
        loading: ['Загрузка',
            '<g class="avatar-ink"><circle cx="12" cy="3.9" r="2.4"/><circle cx="17.7" cy="6.3" r="2.15" opacity=".92"/>' +
            '<circle cx="20.1" cy="12" r="2" opacity=".82"/><circle cx="17.7" cy="17.7" r="1.9" opacity=".73"/>' +
            '<circle cx="12" cy="20.1" r="1.75" opacity=".64"/><circle cx="6.3" cy="17.7" r="1.6" opacity=".55"/>' +
            '<circle cx="3.9" cy="12" r="1.45" opacity=".46"/><circle cx="6.3" cy="6.3" r="1.3" opacity=".37"/></g>'],
        cat: ['Кот',
            '<path class="avatar-tint" d="M3.3 14.4q0-2.6 1.1-4.2l-.2-6.1q3.5 1 5.1 3a13 13 0 0 1 5.4 0q1.6-2 5.1-3l-.2 6.1q1.1 1.6 1.1 4.2c0 3.7-3.4 5.7-8.7 5.7s-8.7-2-8.7-5.7Z"/>' +
            '<path d="M8.2 12.6v1.1m7.6-1.1v1.1m-5.1 1.7L12 16.5l1.3-1.1"/>' +
            '<path stroke-width="1.4" d="m1.5 14.4 3.9 1.1m-3 3.2 3.4-1.5m16.7-2.8-3.9 1.1m3 3.2-3.4-1.5"/>'],
        owl: ['Сова',
            '<path class="avatar-tint" d="M3 4.4q3.6.1 5.1 1.7a10 10 0 0 1 7.8 0Q17.4 4.5 21 4.4l-1.2 5.4c3 6.5-2.6 10.6-7.8 11.1-5.2-.5-10.8-4.6-7.8-11.1Z"/>' +
            '<path stroke-width="1.45" d="M5.2 9Q9 7 12 11q3-4 6.8-2"/>' +
            '<g class="avatar-ink"><circle cx="8.7" cy="12.6" r="1.6"/><circle cx="15.3" cy="12.6" r="1.6"/><path d="m10.2 15.6 1.8-1 1.8 1-1.8 2.5Z"/></g>'],
        fern: ['Папоротник',
            '<path d="M4.6 21q7.3-5.6 11.3-13.6" stroke-width="1.5"/>' +
            '<path class="avatar-ink" d="M8 18.3q-5.5-.9-5.6-6.1 5.4.3 5.6 6.1Zm3.2-4Q5.9 12.2 6.7 7q4.7 1.6 4.5 7.3Zm2.7-4.2q-4.2-2.8-2.2-7.2 3.5 2.8 2.2 7.2Zm1-1.5q.7-6.1 6-6.6-1 5.4-6 6.6Z"/>' +
            '<path class="avatar-ink" opacity=".71" d="M7.5 18q4.7-3 8 .7-4.4 2.8-8-.7Zm3.9-4.5q4.6-3.1 8 .1-4 2.9-8-.1Zm3.1-4.2q3.4-3.4 7.6-1.4-2.9 3.5-7.6 1.4Z"/>'],
        comet: ['Комета',
            '<path class="avatar-tint" d="M8 20.7 19.4 13A5.9 5.9 0 1 0 11 4.6L3.3 16"/>' +
            '<circle cx="15.1" cy="8.9" r="5.8"/><path stroke-width="1.5" d="M14.4 6.2a2.8 2.8 0 0 1 3.3 1.6"/><path d="m8.6 15.4-5.4 5.4"/>'],
        prism: ['Призма',
            '<path class="avatar-tint" d="m11.2 3.7 8.2 15.6H3Z"/><path d="m1.4 10.7 5.8 1.1 7.9-1.2 6.7-3"/>' +
            '<path opacity=".7" d="m15.4 10.9 6.8.4m-6.8.3 6.8 3.6" stroke-width="1.35"/>'],
        shell: ['Ракушка',
            '<path class="avatar-tint" d="M8.8 20 2.9 14C1 12 1.4 9.3 4.2 8.6 4.3 6 6.9 4.5 9.3 5.4a3.2 3.2 0 0 1 5.4 0c2.4-.9 5 .6 5.1 3.2 2.8.7 3.2 3.4 1.3 5.4l-5.9 6Z"/>' +
            '<path stroke-width="1.55" d="M12 16.6V7.4M9.6 17 6.7 10m7.7 7 2.9-7"/>'],
        koi: ['Кои',
            '<g transform="rotate(15 12 12)"><path class="avatar-ink" d="M7.6 8.3q2.3-4.1 7.6-4.1l-2.1 5ZM8.1 15.9l5.2-.8q-.3 3.9-5.8 4.9Z"/>' +
            '<path class="avatar-tint" stroke-width="1.65" d="M2 12.2c1.8-5.6 9.5-7.5 14.4-1.6Q18.6 7.6 22 7q.1 2.6-1.7 5.2 1.8 2.7 1.7 5.2-3.4-.6-5.6-3.6C11.5 19.7 3.8 17.8 2 12.2Z"/>' +
            '<path d="M8.2 7.7q3.1 4.5 0 9" stroke-width="1.45"/><circle class="avatar-ink" cx="5.95" cy="11.7" r="1.15"/>' +
            '<path class="avatar-ink" d="M11 13.2q.8-3.1 4.1-1.5-.3 2.7-4.1 1.5Z"/></g>'],
        key: ['Ключ',
            '<path class="avatar-tint" d="M10.5 10.5a5.6 5.6 0 1 1 3 3l-2.3 2.3-2.5.1-.1 2.6H6.1l-.2 2.4H3v-3Z"/>' +
            '<circle class="avatar-ink" cx="16.8" cy="7.2" r="1.55"/>']
    };
    const storedAvatarIcons = Object.assign(Object.create(null), legacyAvatarIcons, avatarIcons);
    const avatarColors = {
        terracotta: 'Красный',
        coral: 'Оранжевый',
        amber: 'Золотой',
        jade: 'Зелёный',
        mint: 'Мятный',
        sky: 'Голубой',
        ocean: 'Синий',
        ink: 'Тёмно-синий',
        iris: 'Сиреневый',
        violet: 'Фиолетовый',
        rose: 'Розовый',
        slate: 'Серый'
    };
    const avatarBackgrounds = {
        solid: 'Однотонный', glow: 'Свечение', grid: 'Сетка', diagonal: 'Диагонали', dust: 'Звёзды',
        plasma: 'Плазма', ripples: 'Круги', scan: 'Эфир', stardust: 'Кометы'
    };
    let identity = {};
    let identityRef = null;
    let identityListener = null;

    // Keep the private profile preview and the public leaderboard in sync.
    // A missing public nickname must never fall back to a login or email.
    function rankAlias(uid) {
        let hash = 2166136261;
        for (let i = 0; i < uid.length; i++) hash = Math.imul(hash ^ uid.charCodeAt(i), 16777619);
        return 'Игрок ' + (hash >>> 0).toString(36).padStart(7, '0').toUpperCase();
    }

    function profileImageUrl(value, kind) {
        const limit = kind === 'cover' ? 145000 : 48000;
        if (typeof value !== 'string' || value.length > limit || value.length % 4 ||
            !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)) return '';
        return 'data:image/jpeg;base64,' + value;
    }

    function loadProfileMotion() {
        if (document.querySelector('link[data-profile-motion]')) return;
        const stylesheet = document.createElement('link');
        stylesheet.dataset.profileMotion = '';
        stylesheet.rel = 'stylesheet';
        stylesheet.href = new URL('styles/profile-motion.css?v=20261220-1', profileUrl).href;
        stylesheet.addEventListener('error', () => stylesheet.remove(), { once: true });
        document.head.appendChild(stylesheet);
    }

    function avatarMarkup(value, name) {
        const icon = storedAvatarIcons[value?.avatar]?.[1] || '';
        const color = Object.hasOwn(avatarColors, value?.color) ? value.color : 'iris';
        const background = Object.hasOwn(avatarBackgrounds, value?.background) ? value.background : 'solid';
        const monogram = String(value?.monogram || '').trim().toLocaleUpperCase('ru');
        const initial = /^[А-ЯЁA-Z0-9]{1,2}$/.test(monogram)
            ? monogram : (Array.from(String(name || '').trim())[0] || 'А').toLocaleUpperCase('ru');
        const photo = profileImageUrl(value?.avatarImage, 'avatar');
        if (!photo && background !== 'solid') loadProfileMotion();
        return '<span class="account-avatar profile-mark" data-profile-color="' + color +
            '" data-profile-background="' + background + '" aria-hidden="true">' +
            (icon ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">' +
                icon + '</svg>' : '<span class="profile-monogram' + (Array.from(initial).length > 1 ? ' pair' : '') + '">' +
                escapeHtml(initial) + '</span>') +
            (photo ? '<img class="profile-photo" src="' + photo + '" alt="" decoding="async" draggable="false">' : '') + '</span>';
    }

    function refreshIdentity() {
        updateButton();
        const title = document.getElementById('accIdentityName');
        const mark = document.getElementById('accIdentityMark');
        if (!user || !title || !mark) return;
        title.textContent = identity.nickname || user.displayName || 'Мой аккаунт';
        mark.innerHTML = avatarMarkup(identity, identity.nickname || user.displayName || user.email);
    }

    function watchIdentity(account) {
        if (identityRef && identityListener) identityRef.off('value', identityListener);
        identityRef = null;
        identityListener = null;
        identity = {};
        if (!account) return;
        const ref = db.ref('accountProfiles/' + account.uid + '/identity');
        identityRef = ref;
        identityListener = function (snapshot) {
            if (identityRef !== ref || user?.uid !== account.uid) return;
            identity = snapshot.val() || {};
            refreshIdentity();
        };
        ref.on('value', identityListener, function () {
            if (identityRef !== ref) return;
            identity = {};
            refreshIdentity();
        });
    }
    const IC_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="6" y1="18" x2="18" y2="6"/></svg>';
    const IC_GOOGLE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
        '<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z"/>' +
        '<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"/>' +
        '<path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z"/>' +
        '<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"/></svg>';

    const googleButton = '<button type="button" class="account-google-btn" id="accGoogle">' +
        IC_GOOGLE + '<span>Войти через Google</span></button>';
    const appleButtonBlack = new URL('images/sign-in-with-apple-black.png', profileUrl).href;
    const appleButtonWhite = new URL('images/sign-in-with-apple-white.png', profileUrl).href;
    const appleButton = '<button type="button" class="account-apple-btn" id="accApple" aria-label="Вход с Apple">' +
        '<img class="account-apple-light" src="' + appleButtonBlack + '" width="274" height="44" alt="">' +
        '<img class="account-apple-dark" src="' + appleButtonWhite + '" width="274" height="44" alt="">' +
        '</button><span class="account-oauth-progress" id="accAppleProgress" role="status" hidden></span>';

    // ---------- Кнопка в шапке меню ----------
    function buildButton() {
        const header = document.querySelector('.sidebar-header');
        if (document.getElementById('accountBtn')) return;
        const btn = document.createElement('button');
        btn.id = 'accountBtn';
        btn.className = 'account-btn';
        btn.type = 'button';
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.setAttribute('aria-label', 'Войти в аккаунт');
        btn.innerHTML = IC_USER;
        btn.addEventListener('click', onAccountClick);
        if (!header) {
            if (!document.body.classList.contains('home-page')) return;
            btn.classList.add('home-account-btn');
            (document.getElementById('homeControls') || document.body).appendChild(btn);
            bindHomeTools();
            updateButton();
            return;
        }
        let container = header.querySelector('.sidebar-header-buttons');
        if (!container) {
            container = document.createElement('div');
            container.className = 'sidebar-header-buttons';
            header.appendChild(container);
        }
        // Иконка аккаунта — левее кнопки сворачивания «‹» (она должна быть правее аккаунта).
        const collapseBtn = container.querySelector('.sidebar-collapse-btn');
        const settingsBtn = container.querySelector('#settingsButtonSidebar');
        const anchor = collapseBtn || settingsBtn || container.firstChild;
        if (anchor) container.insertBefore(btn, anchor);
        else container.appendChild(btn);
        updateButton();
        if (isForecastPage()) mountReviewPanel();
    }

    function updateButton() {
        const btn = document.getElementById('accountBtn');
        if (!btn) return;
        btn.classList.toggle('is-loading', !authStateKnown);
        if (user) {
            loadAccountMenuStyle();
            const name = identity.nickname || user.displayName || user.email || '';
            btn.classList.add('signed-in');
            btn.title = name || 'Аккаунт';
            btn.setAttribute('aria-label', 'Аккаунт: ' + (name || 'вошли') +
                (reviewCount && !reviewPanel?.bell.isConnected ? '. Новых уведомлений: ' + reviewCount : ''));
            btn.innerHTML = avatarMarkup(identity, name);
            if (reviewCount && !reviewPanel?.bell.isConnected) {
                const count = document.createElement('span');
                count.className = 'account-review-count';
                count.setAttribute('aria-hidden', 'true');
                count.textContent = reviewCount > 99 ? '99+' : String(reviewCount);
                btn.appendChild(count);
            }
        } else {
            btn.classList.remove('signed-in');
            btn.title = 'Войти';
            btn.setAttribute('aria-label', 'Войти в аккаунт');
            btn.innerHTML = IC_USER;
        }
    }

    function isReviewOwner(account) {
        return account?.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
    }

    function updateReviewLink() {
        const onlyArt = reviewSources.art?.count && !reviewSources.notes?.count;
        const ownerUrl = onlyArt ? new URL('index.html#background-review', profileUrl).href : reviewInboxUrl;
        for (const link of document.querySelectorAll('#accountReviewLink, #accountForecastInbox, #profileInboxLink')) {
            link.href = reviewOwnerUid ? ownerUrl : new URL('forecast.html', profileUrl).href;
            const label = link.querySelector('[data-inbox-label]') || link;
            label.textContent = reviewCount ? 'Уведомления · ' + reviewCount : 'Уведомления';
            if (canShowNotifications()) link.setAttribute('aria-haspopup', 'dialog');
        }
    }

    document.addEventListener('click', async event => {
        const link = event.target.closest?.('#accountReviewLink, #accountForecastInbox, #profileInboxLink');
        if (!link || !user || !canShowNotifications() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const uid = user.uid;
        const overlay = link.closest('#accountOverlay');
        if (!reviewOwnerUid && !reviewSources.forecast) {
            if (forecastPresenceKnown && !forecastParticipant) reviewSources.forecast = forecastNoticeState('ready');
            else startForecastNotices();
        }
        const panel = await mountReviewPanel();
        if (uid !== notificationUid || !link.isConnected || overlay?.classList.contains('hidden')) return;
        if (!panel) {
            if (overlay) showError('Не удалось открыть уведомления. Попробуй ещё раз.');
            else link.textContent = 'Повторить открытие уведомлений';
            return;
        }
        if (overlay) hideOverlay();
        panel.show(overlay ? document.getElementById('accountBtn') : link);
    });

    function reviewReadKey(kind) {
        return 'almanion:reviews:read:' + reviewOwnerUid + ':' + kind;
    }

    function storedReviewIds(value) {
        try {
            const ids = JSON.parse(value);
            if (Array.isArray(ids)) return ids.filter(id => typeof id === 'string');
        } catch { /* Keep the in-memory receipts if storage is unavailable. */ }
        return [];
    }

    function markListedNotifications(entries) {
        let changed = false;
        for (const [kind, seen] of readReviews) {
            const listed = entries.filter(item => item.kind === kind);
            if (!listed.some(item => !seen.has(item.id))) continue;
            const key = reviewReadKey(kind);
            for (const id of storedReviewIds(sGet(key))) seen.add(id);
            // Keep the entire visible queue, even when it contains more than 200 requests.
            const ids = new Set([...Array.from(seen).slice(-200), ...listed.map(item => item.id)]);
            readReviews.set(kind, ids);
            sSet(key, JSON.stringify([...ids]));
            changed = true;
        }
        if (entries.some(item => item.kind === 'forecast' && item.unread) && forecastWatch?.inbox) {
            forecastWatch.inbox.mark();
            return true;
        }
        if (changed) showReviewCounts();
        return changed;
    }

    window.addEventListener('storage', event => {
        for (const [kind, seen] of readReviews) {
            if (event.key !== reviewReadKey(kind) || !event.newValue) continue;
            for (const id of storedReviewIds(event.newValue)) seen.add(id);
            // Concurrent tabs may have acknowledged different snapshots of the same queue.
            const stored = new Set(storedReviewIds(sGet(event.key)));
            const size = stored.size;
            for (const item of reviewSources[kind]?.entries || []) {
                if (seen.has(item.id)) stored.add(item.id);
            }
            if (stored.size > size) sSet(event.key, JSON.stringify([...stored]));
            showReviewCounts();
            break;
        }
    });

    function showReviewCounts() {
        let count = 0;
        for (const [kind, source] of Object.entries(reviewSources)) {
            count += source.count;
            const seen = readReviews.get(kind);
            if (!seen) continue;
            for (const item of source.entries) {
                item.unread = !seen.has(item.id);
                if (!item.unread) count--;
            }
        }
        if (reviewCount !== count) {
            reviewCount = count;
            updateButton();
        }
        updateReviewLink();
        if (reviewPanel && notificationUid) reviewPanel.update(reviewSources, count);
    }

    function loadNotificationAsset(node) {
        return new Promise((resolve, reject) => {
            const fail = () => { clearTimeout(timeout); node.remove(); reject(Error('Notification asset unavailable')); };
            const timeout = setTimeout(fail, 12000);
            node.onload = () => { clearTimeout(timeout); resolve(); };
            node.onerror = fail;
            document.head.append(node);
        });
    }

    function loadReviewAssets() {
        if (reviewAssets) return reviewAssets;
        const script = document.createElement('script');
        script.src = new URL('account-notifications.js?v=20261203-1', profileUrl).href;
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = new URL('styles/account-notifications.css?v=20261127-forecast-inbox', profileUrl).href;
        reviewAssets = Promise.all([loadNotificationAsset(css), loadNotificationAsset(script)])
            .then(() => {
                if (!window.AlmanionAccountNotifications?.create) throw new Error('Review panel unavailable');
                return true;
            })
            .catch(() => {
                css.remove();
                script.remove();
                reviewAssets = null;
                return false;
            });
        return reviewAssets;
    }

    function mountReviewPanel() {
        const uid = notificationUid;
        if (!uid || (!reviewOwnerUid && !reviewSources.forecast) || !canShowNotifications()) return Promise.resolve(null);
        return loadReviewAssets().then(loaded => {
            if (!loaded || notificationUid !== uid) return null;
            if (!reviewPanel) reviewPanel = window.AlmanionAccountNotifications.create({
                baseUrl: profileUrl,
                retry() {
                    for (const kind of Object.keys(reviewPaths)) {
                        if (reviewSources[kind]?.status === 'error') watchReviewSource(kind);
                    }
                    if (reviewSources.forecast?.status === 'error') retryForecastNotices();
                },
                resolveReport(id) {
                    if (!reviewOwnerUid || !/^[-_A-Za-z0-9]{20}$/.test(id)) return Promise.reject(new Error('Недоступно'));
                    return db.ref('noteErrorReports/' + id + '/status').set('resolved');
                },
                markListedNotifications
            });
            const controls = isForecastPage() && document.querySelector('.forecast-header .sidebar-header-buttons');
            if (controls && !reviewPanel.bell.isConnected) {
                controls.insertBefore(reviewPanel.bell, controls.querySelector('#accountBtn'));
            }
            showReviewCounts();
            updateButton();
            return reviewPanel;
        });
    }

    function canShowNotifications() {
        return typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';
    }

    const forecastNoticeState = status => ({ status, count: 0, entries: [] });

    function loadForecastAssets() {
        if (window.ForecastNotifications) return Promise.resolve();
        if (!forecastAssets) {
            forecastAssets = (async () => {
                for (const [name, file] of [['PhysicsForecast', 'physics-forecast-core.js'],
                    ['ForecastLedger', 'physics-forecast-ledger.js'], ['ForecastNotifications', 'physics-forecast-notifications.js']]) {
                    if (window[name]) continue;
                    const script = document.createElement('script');
                    script.src = new URL(file + '?v=20261224-creators', profileUrl).href;
                    await loadNotificationAsset(script);
                }
            })().catch(error => { forecastAssets = null; throw error; });
        }
        return forecastAssets;
    }

    function startForecastNotices() {
        if (!notificationUid || forecastWatch) return;
        const uid = notificationUid, watch = {};
        forecastWatch = watch;
        const current = () => forecastWatch === watch && notificationUid === uid;
        reviewSources.forecast = forecastNoticeState('loading');
        if (isForecastPage()) mountReviewPanel();
        loadForecastAssets().then(() => {
            if (!current()) return;
            watch.inbox = window.ForecastNotifications.create({ uid, baseUrl: profileUrl, read: sGet, write: sSet, changed(source) {
                if (!current()) return;
                reviewSources.forecast = source;
                showReviewCounts();
            } });
            if (isForecastPage()) {
                if (marketNoticeFeed?.uid === uid) watch.inbox.update(marketNoticeFeed.engine, marketNoticeFeed.status);
                return;
            }
            const query = db.ref('physicsForecast/events').orderByChild('n');
            const read = window.ForecastLedger.createReader();
            const fail = () => { if (current()) watch.inbox.update(undefined, 'error'); };
            const timeout = setTimeout(fail, 10000);
            const receive = snapshot => {
                if (!current()) return;
                clearTimeout(timeout);
                try { watch.inbox.update(read(snapshot)); } catch { fail(); }
            };
            watch.detach = () => { clearTimeout(timeout); query.off('value', receive); };
            query.on('value', receive, () => { clearTimeout(timeout); fail(); });
        }).catch(() => {
            if (!current()) return;
            reviewSources.forecast = forecastNoticeState('error');
            showReviewCounts();
        });
    }

    function stopForecastNotices() {
        const watch = forecastWatch;
        forecastWatch = null;
        watch?.detach?.();
        watch?.inbox?.stop();
    }

    function retryForecastNotices() {
        if (isForecastPage() && marketNoticeFeed?.status === 'error') { location.reload(); return; }
        stopForecastNotices();
        startForecastNotices();
    }

    window.addEventListener('almanion-forecast-feed', event => {
        const feed = event.detail;
        if (!feed || feed.uid !== notificationUid) return;
        marketNoticeFeed = feed;
        forecastWatch?.inbox?.update(feed.engine, feed.status);
    });

    function watchForecastPresence(uid) {
        // One per-user key avoids replaying the market on unrelated pages for people who have never traded.
        const ref = db.ref('physicsForecast/lastBy/' + uid);
        const receive = snapshot => {
            if (uid !== notificationUid) return;
            forecastPresenceKnown = true;
            if (!snapshot.val?.()) return;
            forecastParticipant = true;
            forecastPresenceOff?.();
            forecastPresenceOff = null;
            startForecastNotices();
        };
        forecastPresenceOff = () => ref.off('value', receive);
        ref.on?.('value', receive, () => {});
    }

    function announceReview(kind) {
        let live = document.getElementById('accountReviewAnnouncement');
        if (!live) {
            live = document.createElement('span');
            live.id = 'accountReviewAnnouncement';
            live.className = 'account-review-sr';
            live.setAttribute('role', 'status');
            document.body.appendChild(live);
        }
        live.textContent = kind === 'reports' ? 'Новое сообщение об ошибке в конспекте.' : kind === 'art' ? 'Новый фон главной на проверке.' : 'Новая версия конспекта на проверке.';
    }

    function watchReviewSource(kind) {
        reviewWatches.get(kind)?.();
        const query = db.ref(reviewPaths[kind]).orderByChild?.('status')?.equalTo?.('pending');
        reviewSources[kind] = { status: query ? 'loading' : 'error', count: 0, entries: [] };
        if (!query) {
            showReviewCounts();
            return;
        }
        const isCurrent = () => reviewWatches.get(kind) === stop && Boolean(reviewOwnerUid);
        function failed() {
            clearTimeout(initialLoad);
            if (!isCurrent()) return;
            reviewSources[kind] = { status: 'error', count: 0, entries: [] };
            showReviewCounts();
        }
        const initialLoad = setTimeout(failed, 10000);
        const handler = snapshot => {
            if (!isCurrent()) return;
            clearTimeout(initialLoad);
            const previous = reviewSources[kind];
            const entries = [];
            for (const [id, record] of Object.entries(snapshot.val?.() || {})) {
                if (!/^[-_A-Za-z0-9]{20}$/.test(id) || !record || typeof record !== 'object') continue;
                const at = Number(record.submittedAt);
                if (kind === 'reports') {
                    if (!/^(?:physics(?:-10|-exam)?|chemistry(?:-10)?|math|geometry(?:-formulas)?|likbez|literature-10|russian-ege)\.html$/.test(record.page)) continue;
                    const url = new URL(record.page, profileUrl);
                    url.hash = encodeURIComponent(record.topic); url.searchParams.set('block', record.block);
                    entries.push({ id, kind, at, context: 'Ошибка · ' + record.title,
                        title: record.comment, description: '«' + record.quote + '»', href: url.href });
                    continue;
                }
                entries.push({
                    id, kind,
                    at: Number.isFinite(at) && at > 0 && at <= 8_640_000_000_000_000 ? at : 0,
                    subject: String(record.subject || ''),
                    title: kind === 'notes' ? String(record.title || 'Версия конспекта') :
                        (record.photo ? 'Фотография' : 'Рисунок'),
                    author: String(record.authorEmail || '')
                });
            }
            const count = typeof snapshot.val === 'function' ? entries.length : snapshot.numChildren?.() || 0;
            reviewSources[kind] = { status: 'ready', count, entries };
            showReviewCounts();
            if (previous.status === 'ready') {
                const previousIds = new Set(previous.entries.map(item => item.id));
                if (entries.some(item => !previousIds.has(item.id))) announceReview(kind);
            }
        };
        const stop = () => {
            clearTimeout(initialLoad);
            query.off('value', handler);
        };
        reviewWatches.set(kind, stop);
        query.on('value', handler, failed);
        showReviewCounts();
    }

    function watchNotificationInbox(account) {
        const uid = account?.uid || '';
        if (notificationUid === uid) return;
        const ownerUid = isReviewOwner(account) ? account.uid : '';
        notificationUid = uid;
        reviewOwnerUid = ownerUid;
        readReviews.clear();
        if (ownerUid) {
            for (const kind of Object.keys(reviewPaths)) {
                readReviews.set(kind, new Set(storedReviewIds(sGet(reviewReadKey(kind)))));
            }
        }
        for (const stop of reviewWatches.values()) stop();
        reviewWatches.clear();
        forecastPresenceOff?.();
        forecastPresenceOff = null;
        stopForecastNotices();
        forecastParticipant = forecastPresenceKnown = false;
        marketNoticeFeed = null;
        for (const kind of Object.keys(reviewSources)) delete reviewSources[kind];
        const announcement = document.getElementById('accountReviewAnnouncement');
        announcement?.remove();
        reviewPanel?.reset();
        reviewPanel = null;
        showReviewCounts();
        if (!uid) return;
        if (ownerUid) {
            for (const kind of Object.keys(reviewPaths)) watchReviewSource(kind);
            if (isForecastPage()) mountReviewPanel();
        }
        if (canShowNotifications()) {
            if (isForecastPage()) startForecastNotices();
            else watchForecastPresence(uid);
        }
    }

    function onAccountClick() {
        if (typeof window.closeMobileMenu === 'function') {
            // не закрываем меню принудительно — окно покажется поверх
        }
        if (user) openAccountMenu(); else openLoginModal(false);
    }

    // ---------- Окно входа ----------
    const accountPhone = window.matchMedia?.(
        '(max-width: 768px), (orientation: landscape) and (max-width: 1024px) and (max-height: 540px) and (pointer: coarse)'
    );

    function followAccountViewport(overlay) {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const resize = () => {
            if (!accountPhone?.matches || overlay.classList.contains('hidden')) return;
            overlay.style.setProperty('--account-top', viewport.offsetTop + 'px');
            overlay.style.setProperty('--account-height', viewport.height + 'px');
            const field = document.activeElement;
            if (!overlay.contains(field) || !field.matches('input')) return;
            const modal = field.closest('.account-modal');
            const bounds = modal.getBoundingClientRect(), input = field.getBoundingClientRect();
            if (input.bottom + 12 > bounds.bottom) modal.scrollTop += input.bottom + 12 - bounds.bottom;
            else if (input.top - 48 < bounds.top) modal.scrollTop -= bounds.top - input.top + 48;
        };
        viewport.addEventListener('resize', resize);
        viewport.addEventListener('scroll', resize, { passive: true });
        overlay.addEventListener('focusin', resize);
    }

    let accountOpener;
    function ensureOverlay() {
        let ov = document.getElementById('accountOverlay');
        if (!ov || ov.classList.contains('hidden')) accountOpener = document.activeElement;
        if (ov) return ov;
        ov = document.createElement('div');
        ov.id = 'accountOverlay';
        ov.className = 'auth-overlay hidden';
        ov.addEventListener('click', function (e) { if (e.target === ov) hideOverlay(); });
        ov.addEventListener('keydown', function (event) {
            if (event.key === 'Tab') {
                const controls = Array.from(ov.querySelectorAll('a[href], input:enabled, button:enabled, summary'))
                    .filter(control => control.tabIndex >= 0 && control.getClientRects().length);
                if (!controls.length) return;
                const current = controls.indexOf(document.activeElement);
                const next = current === -1 ? (event.shiftKey ? controls.length - 1 : 0)
                    : (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
                event.preventDefault();
                controls[next].focus();
                return;
            }
            if (event.key !== 'Escape') return;
            event.preventDefault();
            hideOverlay();
        });
        ov.setAttribute('aria-hidden', 'true');
        document.body.appendChild(ov);
        initSwipeClose(ov);
        followAccountViewport(ov);
        return ov;
    }
    function hideOverlay() {
        const ov = document.getElementById('accountOverlay');
        if (ov) {
            const restoreFocus = ov.contains(document.activeElement);
            for (const input of ov.querySelectorAll('.account-password input')) {
                input.type = 'password';
                input.value = '';
                input.nextElementSibling?.setAttribute('aria-pressed', 'false');
            }
            ov.classList.add('hidden');
            ov.setAttribute('aria-hidden', 'true');
            const button = accountOpener?.isConnected && accountOpener !== document.body && accountOpener.getClientRects().length
                ? accountOpener : document.getElementById('accountBtn');
            accountOpener = null;
            if (restoreFocus) button?.focus({ preventScroll: true });
        }
    }

    // Свайп вниз закрывает окно (как и остальные модальные окна на мобильных).
    function initSwipeClose(overlay) {
        window.bindSheetDismiss?.(overlay, {
            getPanel: () => overlay.querySelector('.auth-modal'),
            backdrop: overlay,
            close: hideOverlay
        });
    }

    function passwordField(id, register, confirmation = false) {
        const label = confirmation ? 'Повторите пароль' : 'Пароль';
        const placeholder = confirmation ? 'Ещё раз' : register ? 'Не менее 6 символов' : 'Ваш пароль';
        const autocomplete = register ? 'new-password' : 'current-password';
        return '<label class="account-field-label" for="' + id + '">' + label + '</label>' +
            '<div class="account-password">' +
                '<input type="password" id="' + id + '" autocomplete="' + autocomplete + '" placeholder="' + placeholder + '" required minlength="6">' +
                '<button type="button" class="account-reveal" aria-controls="' + id + '" aria-pressed="false" aria-label="' +
                    (confirmation ? 'Показать повтор пароля' : 'Показать пароль') + '">' +
                    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                        '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="account-eye-line" d="M4 4l16 16"/>' +
                    '</svg>' +
                '</button>' +
            '</div>';
    }

    function openLoginModal(registerMode) {
        const ov = ensureOverlay();
        let mode = registerMode ? 'register' : 'login';
        let rememberedEmail = '';
        function focusForm() {
            if (ov.classList.contains('hidden') || !ov.querySelector('#accForm')) return;
            if (!accountPhone?.matches || (!document.body.classList.contains('forecast-page') && !window.matchMedia('(pointer: coarse)').matches)) {
                ov.querySelector('#accEmail').focus();
                return;
            }
            const heading = ov.querySelector('#accTitle');
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
        function changeMode(nextMode) {
            if (authBusy) return;
            rememberedEmail = ov.querySelector('#accEmail').value;
            mode = nextMode;
            render();
            focusForm();
        }
        function render() {
            const resetMode = mode === 'reset';
            const submitLabel = resetMode ? 'Отправить письмо' : (mode === 'register' ? 'Зарегистрироваться' : 'Войти');
            ov.innerHTML =
                '<div class="auth-modal account-modal" role="dialog" aria-modal="true" aria-labelledby="accTitle">' +
                    '<button type="button" class="kc-close" id="accClose" aria-label="Закрыть">' + IC_CLOSE + '</button>' +
                    '<div class="auth-icon">' + IC_USER + '</div>' +
                    '<h2 id="accTitle">' + (resetMode ? 'Восстановление пароля' : (mode === 'register' ? 'Регистрация' : 'Вход в аккаунт')) + '</h2>' +
                    (resetMode
                        ? '<p class="account-reset-help" id="accResetHelp">Укажите почту аккаунта. Мы отправим ссылку для выбора нового пароля.</p>'
                        : (appleEnabled ? '<div class="account-oauth-buttons">' + appleButton + googleButton + '</div>' : googleButton) +
                          '<div class="account-or"><span>или</span></div>') +
                    '<form id="accForm" autocomplete="on" data-mode="' + mode + '"' + (resetMode ? ' aria-describedby="accResetHelp"' : '') + '>' +
                        '<label class="account-field-label" for="accEmail">Почта</label>' +
                        '<input type="email" id="accEmail" placeholder="name@example.com" autocomplete="email" autocapitalize="none" spellcheck="false" required>' +
                        (resetMode ? '' : passwordField('accPass', mode === 'register')) +
                        (mode === 'register' ? passwordField('accPassConfirm', true, true) : '') +
                        '<div class="account-error" id="accError" role="alert" hidden></div>' +
                        (resetMode ? '<div class="account-notice" id="accResetStatus" role="status" aria-live="polite" hidden></div>' : '') +
                        '<div class="account-notice" id="accStorageNotice" hidden></div>' +
                        '<button type="submit" class="auth-submit" id="accSubmit" data-label="' + submitLabel + '">' + submitLabel + '</button>' +
                    '</form>' +
                    (mode === 'login' ? '<button type="button" class="account-link" id="accForgot">Забыли пароль?</button>' : '') +
                    '<button type="button" class="account-link" id="accToggle">' +
                        (resetMode ? 'Вернуться ко входу' : (mode === 'register' ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться')) +
                    '</button>' +
                '</div>';
            ov.querySelector('#accEmail').value = rememberedEmail;
            for (const button of ov.querySelectorAll('.account-reveal')) {
                const password = button.previousElementSibling;
                button.addEventListener('mousedown', event => {
                    if (document.activeElement === password) event.preventDefault();
                });
                button.addEventListener('click', () => {
                    const show = password.type === 'password';
                    password.type = show ? 'text' : 'password';
                    button.setAttribute('aria-pressed', String(show));
                });
            }
            ov.querySelector('#accClose').addEventListener('click', hideOverlay);
            const google = ov.querySelector('#accGoogle');
            if (google) google.addEventListener('click', signInGoogle);
            ov.querySelector('#accApple')?.addEventListener('click', function () { popupAuth('apple'); });
            const forgot = ov.querySelector('#accForgot');
            if (forgot) forgot.addEventListener('click', function () { changeMode('reset'); });
            ov.querySelector('#accToggle').addEventListener('click', function () {
                changeMode(mode === 'login' ? 'register' : 'login');
            });
            ov.querySelector('#accForm').addEventListener('submit', function (e) {
                e.preventDefault();
                if (authBusy) return;
                const form = e.currentTarget;
                const emailInput = ov.querySelector('#accEmail');
                emailInput.value = emailInput.value.trim();
                if (!form.reportValidity()) return;
                const email = ov.querySelector('#accEmail').value.trim();
                if (mode === 'reset') {
                    sendPasswordReset(email, form);
                    return;
                }
                const pass = ov.querySelector('#accPass').value;
                if (mode === 'register') {
                    const confirmationInput = ov.querySelector('#accPassConfirm');
                    if (!confirmationInput || pass !== confirmationInput.value) {
                        showError('Пароли не совпадают. Проверьте оба поля.');
                        if (confirmationInput) confirmationInput.focus();
                        return;
                    }
                    doEmail(function () { return auth.createUserWithEmailAndPassword(email, pass); }, function () {
                        if (!form.isConnected || ov.classList.contains('hidden')) return;
                        ov.innerHTML =
                            '<div class="auth-modal account-modal" role="dialog" aria-modal="true" aria-labelledby="registrationComplete">' +
                                '<h2 id="registrationComplete">Аккаунт создан</h2>' +
                                '<a id="registrationVerify" class="auth-submit account-editor-link">Подтвердить почту</a>' +
                                '<button type="button" id="registrationLater" class="account-link">Позже</button></div>';
                        const verify = ov.querySelector('#registrationVerify');
                        verify.href = profileUrl + '#email';
                        verify.addEventListener('click', hideOverlay);
                        ov.querySelector('#registrationLater').addEventListener('click', hideOverlay);
                        verify.focus();
                    });
                } else {
                    doEmail(function () { return auth.signInWithEmailAndPassword(email, pass); });
                }
            });
            updateAuthControls();
        }
        render();
        ov.classList.remove('hidden');
        ov.setAttribute('aria-hidden', 'false');
        if (accountPhone?.matches) focusForm();
        else setTimeout(focusForm, 0);
    }

    const PASSWORD_RESET_COMPLETE = 'Если для этой почты доступно восстановление пароля, письмо со ссылкой будет отправлено. Проверьте входящие и папку «Спам». Если вы использовали другой способ входа, выберите его на странице входа.';

    function passwordResetMessage(err) {
        const code = (err && err.code) || '';
        if (code === 'auth/invalid-email' || code === 'auth/missing-email') return 'Введите корректную почту.';
        if (code === 'auth/network-request-failed') return 'Не удалось отправить письмо: нет связи с сервером. Проверьте интернет и повторите попытку.';
        if (code === 'auth/too-many-requests') return 'Слишком много запросов. Подождите несколько минут и попробуйте снова.';
        return 'Не удалось отправить письмо. Повторите попытку позже.';
    }

    function sendPasswordReset(email, form) {
        if (authBusy) return;
        clearError();
        const status = form.querySelector('#accResetStatus');
        status.hidden = false;
        status.textContent = 'Отправляем письмо…';
        form.setAttribute('aria-busy', 'true');
        setAuthBusy(true, 'Отправляем…', 'reset');
        // Password recovery does not create a session and does not need persistence.
        // Keep completion generic even on projects without email enumeration protection.
        return Promise.resolve()
            .then(function () { return auth.sendPasswordResetEmail(email); })
            .catch(function (err) {
                if (err && (err.code === 'auth/user-not-found' || err.code === 'auth/user-disabled')) return;
                throw err;
            })
            .then(function () { status.textContent = PASSWORD_RESET_COMPLETE; })
            .catch(function (err) {
                status.hidden = true;
                if (document.getElementById('accForm') === form) showError(passwordResetMessage(err));
            })
            .finally(function () {
                form.removeAttribute('aria-busy');
                setAuthBusy(false);
            });
    }

    function doEmail(action, onSuccess = hideOverlay) {
        if (authBusy) return;
        clearError();
        setAuthBusy(true, 'Входим…', 'email');
        persistencePromise
            .then(function () {
                if (!persistenceReady) throw { code: 'auth/web-storage-unsupported' };
                return action();
            })
            .then(onSuccess)
            .catch(function (err) { showError(authMessage(err)); })
            .finally(function () { setAuthBusy(false); });
    }

    function signInGoogle() {
        popupAuth('google');
    }

    function createOAuthProvider(kind) {
        if (kind === 'apple') {
            const provider = new firebase.auth.OAuthProvider('apple.com');
            provider.addScope('email');
            provider.addScope('name');
            return provider;
        }
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return provider;
    }

    function popupAuth(kind, accountToLink) {
        if (authBusy) return;
        clearError();
        if (!persistenceReady) {
            showError('Хранилище авторизации ещё не готово. Подождите секунду и повторите вход.');
            return;
        }
        if (kind === 'apple' && !appleEnabled) return;
        if (accountToLink && auth.currentUser?.uid !== accountToLink.uid) return;

        const brand = kind === 'apple' ? 'Apple' : 'Google';
        const attemptId = ++popupAttemptId;
        const dialog = document.getElementById('accountOverlay')?.firstElementChild;
        const waiting = accountToLink ? 'Подтвердите привязку в окне Apple' : 'Завершите вход в окне ' + brand;
        setAuthBusy(true, waiting, kind);

        // Вызов должен происходить непосредственно из клика: иначе браузер может
        // заблокировать popup. Таймер не отменяет Firebase-запрос, но возвращает
        // управление форме, если встроенный браузер не сообщил о закрытии окна.
        const watchdog = setTimeout(function () {
            if (attemptId !== popupAttemptId) return;
            popupAttemptId++;
            setAuthBusy(false);
            if (dialog?.isConnected) showError('Окно ' + brand + ' не завершило вход. Закройте его и повторите попытку. Если окно не открылось, разрешите всплывающие окна или войдите по почте.');
        }, kind === 'apple' ? 90000 : 45000);

        let popupPromise;
        try {
            const provider = createOAuthProvider(kind);
            popupPromise = accountToLink ? accountToLink.linkWithPopup(provider) : auth.signInWithPopup(provider);
        } catch (err) {
            clearTimeout(watchdog);
            showError(authMessage(err, kind));
            setAuthBusy(false);
            return;
        }

        popupPromise
            .then(function (result) {
                if (attemptId !== popupAttemptId) return;
                if (accountToLink) {
                    const status = document.getElementById('accAppleStatus');
                    if (user?.uid !== result.user?.uid || !status) return;
                    const linkMenu = status.parentElement.querySelector('.account-provider-link');
                    if (linkMenu) linkMenu.hidden = true;
                    status.hidden = false;
                    status.textContent = 'Вход с Apple подключён';
                    if (!status.closest('#accountOverlay').classList.contains('hidden')) status.focus({ preventScroll: true });
                } else if (document.getElementById('accForm')) {
                    hideOverlay();
                }
            })
            .catch(function (err) {
                if (attemptId === popupAttemptId && dialog?.isConnected) showError(authMessage(err, kind));
            })
            .finally(function () {
                clearTimeout(watchdog);
                if (attemptId === popupAttemptId) setAuthBusy(false);
            });
    }

    function setAuthBusy(value, label, target) {
        authBusy = value;
        authBusyTarget = value ? (target || '') : '';
        updateAuthControls(label);
    }

    function updateAuthControls(label) {
        const google = document.getElementById('accGoogle');
        const apple = document.getElementById('accApple');
        const appleLink = document.getElementById('accAppleLink');
        const appleProgress = document.getElementById('accAppleProgress');
        const submit = document.getElementById('accSubmit');
        const signout = document.getElementById('accSignout');
        const notice = document.getElementById('accStorageNotice');
        const resetMode = document.getElementById('accForm')?.dataset.mode === 'reset';
        if (google) {
            google.disabled = authBusy || !persistenceReady;
            const googleLabel = google.querySelector('span');
            if (googleLabel) googleLabel.textContent = authBusyTarget === 'google' && label
                ? label
                : 'Войти через Google';
        }
        if (apple) apple.disabled = authBusy || !persistenceReady;
        if (appleLink) {
            appleLink.disabled = authBusy || !persistenceReady;
            appleLink.textContent = authBusyTarget === 'apple' ? (label || 'Привязываем…') : 'Привязать Apple';
        }
        if (appleProgress) {
            appleProgress.hidden = authBusyTarget !== 'apple';
            if (label || !authBusy) appleProgress.textContent = authBusyTarget === 'apple' ? label : '';
        }
        if (submit) {
            submit.disabled = authBusy || (!resetMode && !persistenceReady);
            if (!authBusy) submit.textContent = submit.dataset.label || 'Войти';
            else if ((authBusyTarget === 'email' || authBusyTarget === 'reset') && label) submit.textContent = label;
        }
        ['accForgot', 'accToggle'].forEach(function (id) {
            const control = document.getElementById(id);
            if (control) control.disabled = authBusy;
        });
        if (signout) {
            signout.disabled = authBusy;
            signout.textContent = authBusyTarget === 'signout' && label ? label : 'Выйти';
        }
        if (notice) {
            notice.hidden = resetMode || persistenceMode === 'local' || persistenceFailure;
            notice.textContent = persistenceMode === 'session'
                ? 'В приватном режиме вход сохранится только до закрытия браузера.'
                : 'Вход сохранится только до обновления этой вкладки.';
        }
        if (persistenceFailure && !resetMode) showError('Браузер полностью запретил хранилище авторизации. Разрешите данные сайта и обновите страницу.');
    }

    function clearError() {
        const el = document.getElementById('accError');
        if (el) { el.textContent = ''; el.hidden = true; }
    }
    function showError(msg) {
        const el = document.getElementById('accError');
        if (el) { el.textContent = msg; el.hidden = false; }
    }
    function authMessage(err, provider) {
        const c = (err && err.code) || '';
        const brand = provider === 'apple' ? 'Apple' : 'Google';
        if (provider === 'apple') {
            if (c === 'auth/account-exists-with-different-credential') return 'Сначала войдите в существующий аккаунт прежним способом, затем добавьте вход с Apple в меню аккаунта.';
            if (c === 'auth/credential-already-in-use') return 'Этот аккаунт Apple уже связан с другим профилем Almanion.';
            if (c === 'auth/provider-already-linked') return 'Вход с Apple уже подключён.';
            if (c === 'auth/operation-not-allowed') return 'Вход с Apple пока недоступен. Войдите другим способом.';
            if (c === 'auth/invalid-credential') return 'Apple не подтвердил вход. Откройте окно входа снова.';
        }
        if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found') return 'Неверная почта или пароль.';
        if (c === 'auth/email-already-in-use') return 'Эта почта уже зарегистрирована — войдите.';
        if (c === 'auth/weak-password') return 'Пароль слишком короткий (мин. 6 символов).';
        if (c === 'auth/invalid-email') return 'Некорректная почта.';
        if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return 'Окно ' + brand + ' закрыто до завершения входа.';
        if (c === 'auth/popup-blocked') return 'Браузер заблокировал окно ' + brand + '. Разрешите всплывающие окна для этого сайта и повторите вход.';
        if (c === 'auth/operation-not-supported-in-this-environment') return 'Этот браузер не поддерживает окно входа ' + brand + '. Откройте сайт в обычном браузере или войдите по почте.';
        if (c === 'auth/network-request-failed') return 'Нет связи с сервером входа. Проверьте интернет и повторите попытку.';
        if (c === 'auth/web-storage-unsupported') return 'Браузер запретил локальное хранилище, поэтому сохранить вход нельзя. Отключите строгий приватный режим для сайта.';
        if (c === 'auth/too-many-requests') return 'Слишком много попыток входа. Подождите несколько минут и попробуйте снова.';
        if (c === 'auth/account-exists-with-different-credential') return 'Аккаунт с этой почтой уже создан другим способом. Войдите по почте, затем повторите вход через Google.';
        if (c === 'auth/user-disabled') return 'Этот аккаунт отключён.';
        if (c === 'auth/operation-not-allowed') return 'Этот способ входа не включён в Firebase.';
        if (c === 'auth/unauthorized-domain') return 'Домен не разрешён в настройках Firebase Auth.';
        const publicCode = c ? c.replace(/^auth\//, '') : '';
        return 'Не удалось войти' + (publicCode ? ` (${publicCode})` : '') + '. Повторите попытку; если ошибка сохранится, обновите страницу.';
    }

    // ---------- Окно «вы вошли» ----------
    function loadAccountMenuStyle() {
        if (document.querySelector('link[data-account-menu]')) return;
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.dataset.accountMenu = '';
        sheet.href = new URL('styles/account-menu.css?v=20261204-2', profileUrl).href;
        sheet.addEventListener('error', () => sheet.remove(), { once: true });
        document.head.appendChild(sheet);
    }

    function openAccountMenu() {
        loadAccountMenuStyle();
        const ov = ensureOverlay();
        const email = (user && user.email) || 'Аккаунт';
        const appleLinked = user.providerData?.some(function (provider) { return provider.providerId === 'apple.com'; });
        ov.innerHTML =
            '<div class="auth-modal account-modal account-session-modal" role="dialog" aria-modal="true" aria-labelledby="accIdentityName">' +
                '<button class="kc-close" id="accClose" aria-label="Закрыть">' + IC_CLOSE + '</button>' +
                '<div class="account-identity"><div class="account-identity-mark" id="accIdentityMark"></div>' +
                    '<div><h2 id="accIdentityName"></h2><p class="account-email">' + escapeHtml(email) + '</p>' +
                        (user.email && !user.emailVerified ? '<a class="account-verify-link" id="accVerifyEmail">Подтвердить почту</a>' : '') + '</div>' +
                '</div>' +
                '<div class="account-error" id="accError" hidden></div>' +
                '<a class="auth-submit account-editor-link" id="accProfile">Мой профиль</a>' +
                '<div class="account-editor-slot" id="accountEditorSlot"></div>' +
                (isReviewOwner(user) ? '<a class="auth-submit account-editor-link" id="accountReviewLink"></a>'
                    : '<a class="auth-submit account-editor-link" id="accountForecastInbox">Уведомления</a>') +
                '<a class="auth-submit account-editor-link" href="/watch/connect.html">Мои часы</a>' +
                (appleEnabled
                    ? '<p class="account-notice" id="accAppleStatus" role="status" tabindex="-1"' + (appleLinked ? '>Вход с Apple подключён' : ' hidden>') + '</p>' +
                      (appleLinked ? '' :
                          '<details class="account-provider-link"><summary>Добавить вход с Apple</summary>' +
                          '<p>Аккаунт Apple и адрес, которым вы поделитесь, будут связаны с этим профилем Almanion.</p>' +
                          '<button type="button" class="account-google-btn" id="accAppleLink">Привязать Apple</button></details>')
                    : '') +
                '<button type="button" class="auth-submit account-signout" id="accSignout">Выйти</button>' +
            '</div>';
        const profileLink = ov.querySelector('#accProfile');
        profileLink.href = profileUrl;
        if (document.getElementById('profileCard')) {
            profileLink.href = '#profileCard';
            profileLink.addEventListener('click', hideOverlay);
        }
        updateReviewLink();
        const verifyLink = ov.querySelector('#accVerifyEmail');
        if (verifyLink) {
            verifyLink.href = profileUrl + '#email';
            verifyLink.addEventListener('click', hideOverlay);
        }
        refreshIdentity();
        const activeAccount = user;
        ov.querySelector('#accAppleLink')?.addEventListener('click', function () { popupAuth('apple', activeAccount); });
        ov.querySelector('#accClose').addEventListener('click', hideOverlay);
        ov.querySelector('#accSignout').addEventListener('click', function () {
            if (authBusy) return;
            const check = new CustomEvent('almanion-before-sign-out', { cancelable: true, detail: {} });
            if (!window.dispatchEvent(check)) {
                if (check.detail.message) showError(check.detail.message);
                return;
            }
            setAuthBusy(true, 'Выходим…', 'signout');
            auth.signOut()
                .then(hideOverlay)
                .catch(function (err) { showError(authMessage(err)); })
                .finally(function () { setAuthBusy(false); });
        });
        showContentEditorLink(ov);
        ov.classList.remove('hidden');
        ov.setAttribute('aria-hidden', 'false');
        if (appleEnabled) updateAuthControls();
        ov.querySelector('#accProfile').focus({ preventScroll: true });
    }

    // ---------- Синхронизация прогресса ----------
    const volatileKcStores = new Map();

    function volatileKcKey(scope, key) { return String(scope || 'guest') + '|' + key; }
    function allKcKeys(scope) {
        const activeScope = String(scope || (user && user.uid) || 'guest');
        const scopedPrefix = activeScope + '|';
        const out = new Set();
        volatileKcStores.forEach(function (_, key) {
            if (key.indexOf(scopedPrefix) === 0) out.add(key.slice(scopedPrefix.length));
        });
        if (kcStorage) {
            kcStorage.list(activeScope, KC_PREFIX).forEach(function (key) { out.add(key); });
            return Array.from(out);
        }
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.indexOf(KC_PREFIX) === 0) out.add(k);
            }
        } catch (_) {}
        return Array.from(out);
    }
    function pageKey(storeKey) { return storeKey.replace(/[.#$/\[\]]/g, '_'); }
    function dataSyncApi() { return window.AlmanionDataSync || null; }

    function kcObject(value) {
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }

    function cloneKcValue(value) {
        if (value == null) return value;
        try { return JSON.parse(JSON.stringify(value)); } catch (_) { return value; }
    }

    function stableKcValue(value) {
        if (Array.isArray(value)) return value.map(stableKcValue);
        if (!value || typeof value !== 'object') return value;
        const out = {};
        Object.keys(value).sort().forEach(function (key) { out[key] = stableKcValue(value[key]); });
        return out;
    }

    function stableKcJson(value) {
        try { return JSON.stringify(stableKcValue(value)); } catch (_) { return String(value); }
    }

    function reviewEventId(event, fallbackId) {
        if (!event || typeof event !== 'object') return '';
        const id = event.id != null ? event.id : event.eventId;
        if (id != null && String(id)) return String(id);
        return fallbackId == null ? '' : String(fallbackId);
    }

    function reviewEventAt(event) {
        event = kcObject(event);
        return Number(event.at || event.reviewedAt || event.timestamp || event.updatedAt) || 0;
    }

    function reviewEventList(value) {
        if (Array.isArray(value)) return value.map(cloneKcValue).filter(function (event) { return event && typeof event === 'object'; });
        if (!value || typeof value !== 'object') return [];
        return Object.keys(value).map(function (key) {
            const event = cloneKcValue(value[key]);
            if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
            if (!reviewEventId(event)) event.id = key;
            return event;
        }).filter(Boolean);
    }

    function compareReviewEvents(a, b) {
        const atDiff = reviewEventAt(a) - reviewEventAt(b);
        if (atDiff) return atDiff > 0 ? 1 : -1;
        const aid = reviewEventId(a);
        const bid = reviewEventId(b);
        if (aid !== bid) return aid > bid ? 1 : -1;
        const aj = stableKcJson(a);
        const bj = stableKcJson(b);
        return aj === bj ? 0 : (aj > bj ? 1 : -1);
    }

    function mergeReviewEvents(a, b) {
        const events = new Map();
        reviewEventList(a).concat(reviewEventList(b)).forEach(function (event) {
            const explicitId = reviewEventId(event);
            const key = explicitId ? 'id:' + explicitId : 'legacy:' + stableKcJson(event);
            const previous = events.get(key);
            if (!previous) {
                events.set(key, cloneKcValue(event));
                return;
            }
            // Event ids are immutable. If an interrupted write nevertheless left
            // one side with a partial event, retain every field and resolve the
            // overlap deterministically so every tab converges on the same value.
            const winner = compareReviewEvents(previous, event) >= 0 ? previous : event;
            const loser = winner === previous ? event : previous;
            events.set(key, Object.assign({}, cloneKcValue(loser), cloneKcValue(winner)));
        });
        return Array.from(events.values()).sort(compareReviewEvents);
    }

    function explicitReviewEventIds(card) {
        const ids = new Set();
        reviewEventList(kcObject(card).reviewEvents).forEach(function (event) {
            const id = reviewEventId(event);
            if (id) ids.add(id);
        });
        return ids;
    }

    function isStrictSuperset(left, right) {
        if (left.size <= right.size) return false;
        for (const id of right) if (!left.has(id)) return false;
        return true;
    }

    function cardRevision(card) {
        card = kcObject(card);
        return Number(card.reviewRevision || card.stateRevision || card.revision
            || (card.__sync && card.__sync.revision)) || 0;
    }

    function compareCardStates(a, b) {
        if (a == null && b == null) return 0;
        if (a == null) return -1;
        if (b == null) return 1;
        if (typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) {
            const aj = stableKcJson(a), bj = stableKcJson(b);
            return aj === bj ? 0 : (aj > bj ? 1 : -1);
        }

        const aIds = explicitReviewEventIds(a);
        const bIds = explicitReviewEventIds(b);
        if (isStrictSuperset(aIds, bIds)) return 1;
        if (isStrictSuperset(bIds, aIds)) return -1;

        // v3 event histories provide a causal signal that is stronger than a
        // client clock. For divergent histories use revision/count first, then
        // a deterministic latest-event tie break. The legacy `last` comparison
        // remains the primary rule only for v2 cards without reviewEvents.
        if (aIds.size || bIds.size) {
            const vectors = [
                [cardRevision(a), cardRevision(b)],
                [aIds.size, bIds.size],
                [Number(a.reps) || 0, Number(b.reps) || 0]
            ];
            for (const pair of vectors) if (pair[0] !== pair[1]) return pair[0] > pair[1] ? 1 : -1;
            const aEvents = reviewEventList(a.reviewEvents).sort(compareReviewEvents);
            const bEvents = reviewEventList(b.reviewEvents).sort(compareReviewEvents);
            const latestCmp = compareReviewEvents(aEvents[aEvents.length - 1], bEvents[bEvents.length - 1]);
            if (latestCmp) return latestCmp;
        }

        const legacyVectors = [
            [Number(a.last) || 0, Number(b.last) || 0],
            [Number(a.updatedAt) || 0, Number(b.updatedAt) || 0],
            [cardRevision(a), cardRevision(b)],
            [Number(a.reps) || 0, Number(b.reps) || 0],
            [Number(a.lapses) || 0, Number(b.lapses) || 0]
        ];
        for (const pair of legacyVectors) if (pair[0] !== pair[1]) return pair[0] > pair[1] ? 1 : -1;
        const aj = stableKcJson(a), bj = stableKcJson(b);
        return aj === bj ? 0 : (aj > bj ? 1 : -1);
    }

    function mergeCardStates(a, b) {
        if (a == null) return cloneKcValue(b);
        if (b == null) return cloneKcValue(a);
        if (typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) {
            return cloneKcValue(compareCardStates(a, b) >= 0 ? a : b);
        }
        const useA = compareCardStates(a, b) >= 0;
        const winner = useA ? a : b;
        const loser = useA ? b : a;
        const out = Object.assign({}, cloneKcValue(loser), cloneKcValue(winner));
        if (Object.prototype.hasOwnProperty.call(a, 'reviewEvents')
            || Object.prototype.hasOwnProperty.call(b, 'reviewEvents')) {
            out.reviewEvents = mergeReviewEvents(a.reviewEvents, b.reviewEvents);
        }
        return out;
    }

    function parseKcStore(raw) {
        try {
            const parsed = JSON.parse(raw || '{}');
            return kcObject(parsed);
        } catch (_) { return {}; }
    }

    function getLocal(k, scope) {
        const activeScope = scope || (user && user.uid) || 'guest';
        const persisted = parseKcStore(kcStorage ? kcStorage.get(k, activeScope) : sGet(k));
        const volatile = volatileKcStores.get(volatileKcKey(activeScope, k));
        return volatile ? mergeStores(persisted, volatile) : persisted;
    }

    function reportKcPersistence(storeKey, persisted, source) {
        if (persisted !== false) return;
        console.warn('Almanion account: knowledge progress is kept in memory because local storage is unavailable.');
        try {
            window.dispatchEvent(new CustomEvent('kc-store-sync-status', {
                detail: { key: storeKey, persisted: false, source: source || 'account' }
            }));
        } catch (_) {}
    }

    function storeUpdatedAt(store) {
        store = store || {};
        let updatedAt = Number(store.__meta && store.__meta.updatedAt) || 0;
        reviewEventList(store.reviewEvents).forEach(function (event) {
            updatedAt = Math.max(updatedAt, reviewEventAt(event));
        });
        reviewEventList(store.__meta && store.__meta.reviewEvents).forEach(function (event) {
            updatedAt = Math.max(updatedAt, reviewEventAt(event));
        });
        Object.keys(store).forEach(function (key) {
            if (key === '__meta' || key === 'reviewEvents') return;
            // `due` is a future study deadline, not a modification time. Using it
            // here can make an older schedule overwrite answers from another device.
            const card = kcObject(store[key]);
            updatedAt = Math.max(updatedAt, Number(card.updatedAt) || 0, Number(card.last) || 0);
            reviewEventList(card.reviewEvents).forEach(function (event) {
                updatedAt = Math.max(updatedAt, reviewEventAt(event));
            });
        });
        return updatedAt;
    }

    function mergeStores(a, b) {
        a = a || {}; b = b || {};
        // A confirmed reset starts a new history for this page. A late sync
        // from the previous history must not put its cards back in the deck.
        const resetA = Number(a.__meta && a.__meta.resetAt) || 0;
        const resetB = Number(b.__meta && b.__meta.resetAt) || 0;
        if (resetA !== resetB) return cloneKcValue(resetA > resetB ? a : b);
        const out = {};
        const keys = new Set(Object.keys(a).concat(Object.keys(b)));
        keys.forEach(function (k) {
            if (k === '__meta') { out.__meta = mergeMeta(a.__meta, b.__meta); return; }
            if (k === 'reviewEvents') { out.reviewEvents = mergeReviewEvents(a.reviewEvents, b.reviewEvents); return; }
            const av = a[k], bv = b[k];
            out[k] = mergeCardStates(av, bv);
        });
        return out;
    }

    function hasContentEditorAccess(account) {
        if (!account) return Promise.resolve(false);
        const owner = account.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        return owner
            ? Promise.resolve(true)
            : db.ref('adminRoles/' + account.uid + '/contentEditor').once('value')
                .then(function (snapshot) { return snapshot.val() === true; })
                .catch(function () { return false; });
    }

    function hasSiteAdminAccess(account) {
        if (!account) return Promise.resolve(false);
        const owner = account.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        return owner
            ? Promise.resolve(true)
            : db.ref('adminRoles/' + account.uid + '/siteAdmin').once('value')
                .then(function (snapshot) { return snapshot.val() === true; })
                .catch(function () { return false; });
    }

    function hasEnglishAccess(account) {
        if (!account) return Promise.resolve(false);
        const owner = account.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        return owner
            ? Promise.resolve(true)
            : db.ref('adminRoles/' + account.uid + '/englishAccess').once('value')
                .then(function (snapshot) { return snapshot.val() === true; })
                .catch(function () { return false; });
    }

    function hasDutyEditorAccess(account) {
        if (!account) return Promise.resolve(false);
        const owner = account.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        return owner
            ? Promise.resolve(true)
            : db.ref('adminRoles/' + account.uid + '/dutyEditor').once('value')
                .then(function (snapshot) { return snapshot.val() === true; })
                .catch(function () { return false; });
    }

    function hasTourEditorAccess(account) {
        if (!account) return Promise.resolve(false);
        const owner = account.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        return owner
            ? Promise.resolve(true)
            : db.ref('adminRoles/' + account.uid + '/tourEditor').once('value')
                .then(function (snapshot) { return snapshot.val() === true; })
                .catch(function () { return false; });
    }

    function createHomeAccessLink(kind) {
        const link = document.createElement('a');
        link.className = 'home-editor-link';
        if (kind === 'planner') {
            link.id = 'homePlannerLink';
            link.href = 'planner.html';
            link.classList.add('home-planner-link');
            link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v3m12-3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z"/><path d="M8 12h3v3H8z"/></svg><span>Планировщик</span>';
        } else if (kind === 'constructor') {
            link.id = 'homeConstructorLink';
            link.href = 'constructor.html';
            link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg><span>Конструктор</span>';
        } else {
            link.id = 'homeAdminLink';
            link.href = 'admin.html';
            link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-2.8 8-7 10-4.2-2-7-5.4-7-10V6l7-3Z"/><path d="M9 12l2 2 4-4"/></svg><span>Админ-панель</span>';
        }
        return link;
    }

    function detachHomeRolesListener() {
        if (homeRolesRef && homeRolesHandler) {
            try { homeRolesRef.off('value', homeRolesHandler); } catch (_) {}
        }
        homeRolesRef = null;
        homeRolesHandler = null;
    }

    function bindHomeTools() {
        const menu = document.getElementById('homeAdminTools');
        if (!menu) return;
        const trigger = menu.querySelector('summary');
        document.addEventListener('click', event => {
            if (!menu.open) return;
            if (!menu.contains(event.target)) menu.open = false;
            else if (event.target.closest('.home-editor-link')) {
                menu.open = false;
                trigger.focus({ preventScroll: true });
            }
        });
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !menu.open) return;
            menu.open = false;
            trigger.focus({ preventScroll: true });
            event.preventDefault();
        });
        menu.addEventListener('focusout', event => {
            if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
        });
    }

    function showHomeTools(slot, visible) {
        const menu = slot.closest('details') || slot;
        if (!visible && menu.open) {
            if (menu.contains(document.activeElement)) document.getElementById('accountBtn')?.focus({ preventScroll: true });
            menu.open = false;
        }
        menu.hidden = !visible;
    }

    function clearHomeAccessLinks(slot) {
        showHomeTools(slot, false);
        slot.replaceChildren();
        delete slot.dataset.accessSignature;
    }

    function renderHomeAccessLinks(slot, contentEditor, siteAdmin, plannerOwner) {
        const signature = (contentEditor ? '1' : '0') + (siteAdmin ? '1' : '0') + (plannerOwner ? '1' : '0');
        if (slot.dataset.accessSignature === signature) return;
        slot.dataset.accessSignature = signature;
        if (slot.contains(document.activeElement)) slot.closest('details')?.querySelector('summary').focus({ preventScroll: true });
        slot.replaceChildren();
        if (contentEditor) slot.appendChild(createHomeAccessLink('constructor'));
        if (siteAdmin) slot.appendChild(createHomeAccessLink('admin'));
        if (plannerOwner) slot.appendChild(createHomeAccessLink('planner'));
        if (contentEditor) {
            const artwork = document.createElement('button');
            artwork.type = 'button';
            artwork.className = 'home-editor-link';
            artwork.dataset.homeArtOpen = '';
            artwork.setAttribute('aria-haspopup', 'dialog');
            artwork.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20c3 0 8-.3 8-5a3 3 0 0 0-6 0c0 2-1 4-2 5ZM10 12l7-8a2.1 2.1 0 0 1 3 3l-8 7"/></svg><span>Фон главной</span>';
            slot.appendChild(artwork);
        }
        showHomeTools(slot, slot.childElementCount > 0);
    }

    function updateContestsLinks(allowed) {
        document.querySelectorAll('[data-contests-link]').forEach(link => { link.hidden = !allowed; });
    }

    function updateHomeAccessLinks() {
        updateContestsLinks(false);
        const slot = document.getElementById('homePrivilegedActions');
        if (!slot) return;
        const checkedUser = user;
        const generation = ++homeAccessGeneration;
        detachHomeRolesListener();
        clearHomeAccessLinks(slot);
        if (!checkedUser) return;
        const owner = checkedUser.uid === '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
        if (owner) {
            renderHomeAccessLinks(slot, true, true, true);
            updateContestsLinks(!checkedUser.isAnonymous && !!checkedUser.email);
            return;
        }

        const rolesRef = db.ref('adminRoles/' + checkedUser.uid);
        const handleRoles = function (snapshot) {
            if (generation !== homeAccessGeneration || user !== checkedUser || !slot.isConnected) return;
            const roles = snapshot.val() || {};
            renderHomeAccessLinks(slot, roles.contentEditor === true, roles.siteAdmin === true, false);
            updateContestsLinks(!checkedUser.isAnonymous && !!checkedUser.email && roles.contestsAccess === true);
        };
        homeRolesRef = rolesRef;
        homeRolesHandler = handleRoles;
        rolesRef.on('value', handleRoles, function () {
            if (generation !== homeAccessGeneration || user !== checkedUser || !slot.isConnected) return;
            renderHomeAccessLinks(slot, false, false, false);
        });
    }

    function showContentEditorLink(overlay) {
        if (!user || !overlay) return;
        const slot = overlay.querySelector('#accountEditorSlot');
        if (!slot) return;
        hasContentEditorAccess(user).then(function (allowed) {
            if (!allowed || !slot.isConnected) return;
            const link = document.createElement('a');
            link.href = 'constructor.html';
            link.className = 'auth-submit account-editor-link';
            link.textContent = 'Конструктор конспектов';
            slot.appendChild(link);
        });
    }

    function mergeMeta(a, b) {
        a = a || {}; b = b || {};
        const aUpdatedAt = Number(a.updatedAt) || 0;
        const bUpdatedAt = Number(b.updatedAt) || 0;
        const newer = bUpdatedAt !== aUpdatedAt
            ? (bUpdatedAt > aUpdatedAt ? b : a)
            : (stableKcJson(b) >= stableKcJson(a) ? b : a);
        const older = newer === b ? a : b;
        const out = Object.assign({}, older, newer);
        // Две вкладки могут познакомить пользователя с новыми карточками в один
        // день. Берём больший счётчик, чтобы синхронизация не обнулила дневной лимит.
        if (a.introDate && a.introDate === b.introDate) {
            out.introDate = a.introDate;
            out.introCount = Math.max(a.introCount || 0, b.introCount || 0);
        }
        if (Object.prototype.hasOwnProperty.call(a, 'reviewEvents')
            || Object.prototype.hasOwnProperty.call(b, 'reviewEvents')) {
            out.reviewEvents = mergeReviewEvents(a.reviewEvents, b.reviewEvents);
        }
        out.schema = Math.max(Number(a.schema) || 0, Number(b.schema) || 0) || out.schema;
        out.updatedAt = Math.max(aUpdatedAt, bUpdatedAt);
        return out;
    }

    function applyRemotePage(storeKey, remoteStore, uid) {
        const scope = uid || (user && user.uid) || 'guest';
        const merged = mergeStores(getLocal(storeKey, scope), remoteStore);
        applyingRemote = true;
        let persisted = false;
        try { persisted = (kcStorage ? kcStorage.set(storeKey, JSON.stringify(merged), scope) : sSet(storeKey, JSON.stringify(merged))) === true; }
        catch (_) { persisted = false; }
        finally { applyingRemote = false; }
        const volatileKey = volatileKcKey(scope, storeKey);
        if (persisted) volatileKcStores.delete(volatileKey);
        else volatileKcStores.set(volatileKey, cloneKcValue(merged));
        reportKcPersistence(storeKey, persisted, 'cloud');
        if (window.KC && typeof window.KC.reload === 'function') {
            window.KC.reload(storeKey, cloneKcValue(merged), { persisted: persisted, source: 'cloud' });
        }
    }
    function pushPage(storeKey, suppliedStore, suppliedUpdatedAt) {
        if (!kcRef) return false;
        const hasSuppliedStore = suppliedStore && typeof suppliedStore === 'object' && !Array.isArray(suppliedStore);
        const local = hasSuppliedStore
            ? mergeStores(getLocal(storeKey, user && user.uid), suppliedStore)
            : getLocal(storeKey, user && user.uid);
        const updatedAt = Math.max(storeUpdatedAt(local), Number(suppliedUpdatedAt) || 0) || Date.now();
        if (kcStore) {
            try {
                kcStore.set(pageKey(storeKey), { key: storeKey, store: local }, { updatedAt: updatedAt });
                return true;
            } catch (err) {
                console.warn('Almanion account: progress could not be queued for sync.', err);
                reportKcPersistence(storeKey, false, 'sync-queue');
                return false;
            }
        }
        kcRef.child(pageKey(storeKey))
            .set(JSON.stringify({ key: storeKey, store: local }))
            .catch(function (err) { console.warn('Almanion account: progress sync failed.', err); });
        return true;
    }

    function startKcSync(uid) {
        stopKcSync();
        const generation = ++syncGeneration;
        kcRef = db.ref('kc/' + uid);
        const sync = dataSyncApi();
        if (sync) {
            kcStore = sync.createCollection({
                namespace: 'knowledgeCheck',
                owner: uid,
                storageKey: 'almanion_kc_sync_uid_' + uid,
                decodeRemote: function (remote) {
                    const records = {};
                    Object.keys(remote || {}).forEach(function (pk) {
                        try {
                            const blob = typeof remote[pk] === 'string' ? JSON.parse(remote[pk]) : remote[pk];
                            if (!blob || !blob.key) return;
                            records[pk] = {
                                key: blob.key,
                                store: blob.store || {},
                                updatedAt: storeUpdatedAt(blob.store || {}),
                                __sync: blob.__sync
                            };
                        } catch (_) {}
                    });
                    return records;
                },
                encodeRemote: function (record) {
                    const clean = sync.remoteRecord(record);
                    return JSON.stringify({ key: clean.key, store: clean.store, __sync: clean.__sync });
                },
                mergeRecord: function (localRecord, remoteRecord) {
                    const localMeta = sync.metadata(localRecord);
                    const remoteMeta = sync.metadata(remoteRecord);
                    if (localMeta.deleted || remoteMeta.deleted) {
                        return sync.compareRecords(localRecord, remoteRecord) >= 0 ? localRecord : remoteRecord;
                    }
                    const mergedStore = mergeStores(localRecord.store || {}, remoteRecord.store || {});
                    const winner = sync.compareRecords(localRecord, remoteRecord) >= 0 ? localRecord : remoteRecord;
                    const differsFromRemote = stableKcJson(mergedStore) !== stableKcJson(remoteRecord.store || {});
                    const updatedAt = Math.max(
                        localMeta.updatedAt,
                        remoteMeta.updatedAt,
                        storeUpdatedAt(mergedStore)
                    );
                    return {
                        key: winner.key || localRecord.key || remoteRecord.key,
                        store: mergedStore,
                        updatedAt: updatedAt,
                        __sync: {
                            schema: 1,
                            revision: Math.max(localMeta.revision, remoteMeta.revision) + (differsFromRemote ? 1 : 0),
                            updatedAt: updatedAt,
                            deviceId: differsFromRemote
                                ? (localMeta.deviceId || remoteMeta.deviceId)
                                : (sync.metadata(winner).deviceId || ''),
                            deleted: false,
                            pending: differsFromRemote
                        }
                    };
                },
                onChange: function (records, detail) {
                    if (generation !== syncGeneration || !user || user.uid !== uid) return;
                    if (detail && detail.type === 'error') {
                        console.warn('Almanion account: progress sync deferred.', detail.error);
                        return;
                    }
                    if (detail && (detail.type === 'set' || detail.type === 'ack')) return;
                    Object.keys(records || {}).forEach(function (pk) {
                        const record = records[pk];
                        if (record && record.key && !(record.__sync && record.__sync.deleted)) {
                            applyRemotePage(record.key, record.store || {}, uid);
                        }
                    });
                }
            });

            // Первый вход переносит имеющийся локальный прогресс. Сравниваем
            // содержимое по карточкам: одинаковое клиентское время не должно
            // скрыть карточку или событие, созданные в другой вкладке.
            allKcKeys(uid).forEach(function (storeKey) {
                const local = getLocal(storeKey, uid);
                if (!Object.keys(local).length) return;
                const id = pageKey(storeKey);
                const current = kcStore.get(id, { includeDeleted: true });
                const currentStore = current && !(current.__sync && current.__sync.deleted)
                    ? (current.store || {})
                    : {};
                const mergedStore = mergeStores(currentStore, local);
                if (!current || stableKcJson(mergedStore) !== stableKcJson(currentStore)) {
                    kcStore.set(id, { key: storeKey, store: mergedStore }, {
                        updatedAt: Math.max(
                            storeUpdatedAt(mergedStore),
                            current ? sync.metadata(current).updatedAt : 0
                        ) || Date.now(),
                        flush: false
                    });
                }
            });
            kcStore.connect(kcRef);
            return;
        }
        kcRef.once('value').then(function (snap) {
            if (generation !== syncGeneration || !user || user.uid !== uid || !kcRef) return;
            const remote = snap.val() || {};
            Object.keys(remote).forEach(function (pk) {
                try { const blob = JSON.parse(remote[pk]); if (blob && blob.key) applyRemotePage(blob.key, blob.store, uid); } catch (_) {}
            });
            // выгружаем все локальные страницы (объединённые) в облако
            allKcKeys(uid).forEach(function (storeKey) { pushPage(storeKey); });
            kcRef.on('value', onRemote, function () {});
        }).catch(function (err) {
            if (generation !== syncGeneration || !kcRef) return;
            console.warn('Almanion account: initial progress sync failed.', err);
            try { kcRef.on('value', onRemote, function () {}); } catch (_) {}
        });
    }
    function onRemote(snap) {
        const remote = snap.val() || {};
        Object.keys(remote).forEach(function (pk) {
            try { const blob = JSON.parse(remote[pk]); if (blob && blob.key) applyRemotePage(blob.key, blob.store, user && user.uid); } catch (_) {}
        });
    }
    function stopKcSync() {
        syncGeneration++;
        if (kcStore) { kcStore.disconnect(); kcStore = null; }
        if (kcRef) { try { kcRef.off(); } catch (_) {} kcRef = null; }
    }

    function startSettingsSync(uid) {
        settingsSyncUid = uid;
        const sync = dataSyncApi();
        const settingsApi = window.AlmanionSettings;
        if (!sync || !settingsApi || !settingsApi.ready || !user || user.uid !== uid) return;
        if (settingsStore) settingsStore.disconnect();

        const storageKey = 'almanion_settings_sync_uid_' + uid;
        const visualDefaultsVersion = Number(settingsApi.visualDefaultsVersion || 1);
        const mergeSettingsRecord = function (localRecord, remoteRecord) {
            const localValue = (localRecord && localRecord.value) || {};
            const remoteValue = (remoteRecord && remoteRecord.value) || {};
            const localVersion = Number(localValue.visualDefaultsVersion) || 0;
            const remoteVersion = Number(remoteValue.visualDefaultsVersion) || 0;

            // Once another device has completed the one-time migration, its
            // current preferences are authoritative and must not be reset again.
            if (remoteVersion >= visualDefaultsVersion) {
                if (localVersion < visualDefaultsVersion) return remoteRecord;
                return sync.compareRecords(localRecord, remoteRecord) >= 0 ? localRecord : remoteRecord;
            }
            if (localVersion >= visualDefaultsVersion) {
                const mergedValue = settingsApi.migrateVisualDefaults(Object.assign({}, localValue, remoteValue));
                const localMeta = sync.metadata(localRecord);
                const remoteMeta = sync.metadata(remoteRecord);
                return sync.normalizeRecord(Object.assign({}, localRecord, { value: mergedValue }), {
                    revision: Math.max(localMeta.revision, remoteMeta.revision),
                    updatedAt: Math.max(localMeta.updatedAt, remoteMeta.updatedAt),
                    deviceId: localMeta.deviceId,
                    pending: true
                });
            }
            return sync.compareRecords(localRecord, remoteRecord) >= 0 ? localRecord : remoteRecord;
        };
        let preferencesReady = false;
        const reconcilePreferences = function (records) {
            if (!settingsStore || !user || user.uid !== uid) return;
            const preferences = records && records.preferences;
            if (!preferences || (preferences.__sync && preferences.__sync.deleted)) {
                // Do not invent a fresh account value after a failed initial read:
                // it could overwrite an existing cloud preference set on another device.
                if (!settingsStore.remoteObserved || preferencesReady) return;
                const migrated = settingsApi.migrateVisualDefaults(settingsApi.get());
                preferencesReady = true;
                settingsApi.applySynced(migrated);
                settingsStore.set('preferences', { value: migrated }, { updatedAt: Date.now() });
                return;
            }

            const value = preferences.value || {};
            if (Number(value.visualDefaultsVersion) < visualDefaultsVersion) {
                const migrated = settingsApi.migrateVisualDefaults(value);
                preferencesReady = true;
                settingsApi.applySynced(migrated);
                settingsStore.set('preferences', { value: migrated }, { updatedAt: Date.now() });
                return;
            }
            preferencesReady = true;
            settingsApi.applySynced(value);
        };

        settingsStore = sync.createCollection({
            namespace: 'settings',
            owner: uid,
            storageKey: storageKey,
            mergeRecord: mergeSettingsRecord,
            onChange: function (records, detail) {
                if (!user || user.uid !== uid || settingsStore == null) return;
                if (detail && detail.type === 'error') {
                    console.warn('Almanion account: settings sync deferred.', detail.error);
                    return;
                }
                if (detail && (detail.type === 'set' || detail.type === 'ack')) return;
                reconcilePreferences(records);
            }
        });
        const activeStore = settingsStore;
        activeStore.connect(db.ref('userSettings/' + uid)).then(function () {
            if (settingsStore !== activeStore || !user || user.uid !== uid) return;
            reconcilePreferences(activeStore.snapshot({ includeDeleted: true }));
        });
    }

    function stopSettingsSync() {
        settingsSyncUid = null;
        if (settingsStore) settingsStore.disconnect();
        settingsStore = null;
    }

    function registerAccountDirectory(account) {
        if (!account || !account.uid || !account.email) return;
        db.ref('accountDirectory/' + account.uid).set({
            email: String(account.email).trim(),
            displayName: String(account.displayName || '').slice(0, 120),
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        }).catch(function (err) {
            // Старые Firebase Rules могут ещё не содержать accountDirectory.
            // На вход и синхронизацию пользовательских данных это не влияет.
            console.warn('Almanion account: directory update failed.', err);
        });
    }

    // Локальные изменения прогресса (событие из knowledge-check.js) → выгрузка
    window.addEventListener('kc-store-changed', function (e) {
        if (applyingRemote) return;
        const detail = e && e.detail || {};
        const k = detail.key;
        if (!k) return;
        const hasPayload = detail.store && typeof detail.store === 'object' && !Array.isArray(detail.store);
        let payload = null;
        if (hasPayload) {
            // The event payload is the state that produced the event. Reading
            // localStorage again can return an older value after quota/private-mode
            // failures or a write from another tab.
            if (kcStorage && detail.scope && detail.scope !== user?.uid) return;
            payload = mergeStores(getLocal(k, user && user.uid), detail.store);
            if (detail.persisted === false) {
                volatileKcStores.set(volatileKcKey(user && user.uid, k), cloneKcValue(payload));
                reportKcPersistence(k, false, 'knowledge-check');
            } else if (detail.persisted === true) {
                volatileKcStores.delete(volatileKcKey(user && user.uid, k));
            }
        }
        if (!user || !kcRef) return;
        pushPage(k, payload, detail.updatedAt);
    });

    window.addEventListener('almanion-sync-retry', function () {
        if (user && kcRef) allKcKeys(user.uid).forEach(function (storeKey) { pushPage(storeKey); });
        if (kcStore) kcStore.flush();
        if (settingsStore) settingsStore.flush();
    });

    window.addEventListener('almanion-settings-ready', function () {
        if (user && settingsSyncUid === user.uid) startSettingsSync(user.uid);
    });

    window.addEventListener('almanion-settings-changed', function (event) {
        if (!user || !settingsStore) return;
        const detail = event && event.detail;
        if (!detail || !detail.settings) return;
        settingsStore.set('preferences', { value: detail.settings }, {
            updatedAt: Number(detail.updatedAt) || Date.now()
        });
    });

    // ---------- Состояние входа ----------
    auth.onAuthStateChanged(function (u) {
        authStateKnown = true;
        // Гость Матцентра не является зарегистрированным аккаунтом сайта.
        if (u && u.isAnonymous) u = null;
        if (user && user.uid !== u?.uid) {
            const overlay = document.getElementById('accountOverlay');
            if (overlay?.querySelector('#accIdentityName, #registrationComplete')) {
                hideOverlay();
                overlay.replaceChildren();
            }
        }
        user = u;
        watchIdentity(u);
        watchNotificationInbox(u);
        if (kcStorage) kcStorage.setScope(u ? u.uid : 'guest');
        updateButton();
        updateHomeAccessLinks();
        if (u) {
            registerAccountDirectory(u);
            startKcSync(u.uid);
            startSettingsSync(u.uid);
        } else {
            stopKcSync();
            stopSettingsSync();
        }
        window.dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: user } }));
    }, function (err) {
        authStateKnown = true;
        user = null;
        watchIdentity(null);
        watchNotificationInbox(null);
        hideOverlay();
        if (kcStorage) kcStorage.setScope('guest');
        updateButton();
        updateHomeAccessLinks();
        console.warn('Almanion account: auth state restore failed.', err);
        window.dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: null } }));
    });

    window.addEventListener('pageshow', function (event) {
        if (!event.persisted) return;
        updateHomeAccessLinks();
        watchNotificationInbox(user);
    });

    window.addEventListener('pagehide', function (event) {
        if (!event.persisted) return;
        homeAccessGeneration++;
        watchNotificationInbox(null);
        updateContestsLinks(false);
        detachHomeRolesListener();
        const slot = document.getElementById('homePrivilegedActions');
        if (slot) clearHomeAccessLinks(slot);
    });

    window.AlmanionAccount = {
        open: onAccountClick,
        openLogin: function () { openLoginModal(false); },
        openAccount: function () { if (user) openAccountMenu(); else openLoginModal(false); },
        getUser: function () { return user; },
        isReady: function () { return authStateKnown; },
        profile: {
            icons: avatarIcons, hasIcon: avatar => Object.hasOwn(storedAvatarIcons, avatar),
            iconName: avatar => storedAvatarIcons[avatar]?.[0], rankAlias, passwordResetMessage,
            colors: avatarColors, backgrounds: avatarBackgrounds, avatarMarkup, imageUrl: profileImageUrl
        },
        hasContentEditorAccess: hasContentEditorAccess,
        hasSiteAdminAccess: hasSiteAdminAccess,
        hasEnglishAccess: hasEnglishAccess,
        hasDutyEditorAccess: hasDutyEditorAccess,
        hasTourEditorAccess: hasTourEditorAccess,
        exportData: function () {
            const sync = dataSyncApi();
            if (!sync) throw new Error('Слой синхронизации ещё не загружен');
            return sync.exportData();
        },
        importData: function (backup, options) {
            const sync = dataSyncApi();
            if (!sync) throw new Error('Слой синхронизации ещё не загружен');
            const changed = sync.importData(backup);
            window.dispatchEvent(new CustomEvent('almanion-data-imported', { detail: { changed: changed } }));
            if (!options || options.reload !== false) window.location.reload();
            return changed;
        },
        syncNow: function () {
            const tasks = [];
            if (kcStore) tasks.push(kcStore.flush());
            if (settingsStore) tasks.push(settingsStore.flush());
            window.dispatchEvent(new CustomEvent('almanion-sync-retry'));
            return Promise.all(tasks);
        },
        auth: auth,
        database: db
    };
    function escapeHtml(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildButton);
    else buildButton();
})();
