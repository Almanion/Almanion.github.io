(function () {
    'use strict';

    var tabs = Array.from(document.querySelectorAll('.grade-tab'));
    var panels = Array.from(document.querySelectorAll('.grade-panel'));
    var tabList = document.querySelector('.grade-tabs');
    var extraSection = document.querySelector('.extra-section');
    var extraAnimation = null;
    var layoutFrame = 0;
    var layoutStartGrade = '';
    var layoutStartTop = null;
    var initialEntranceTimer = 0;
    var currentGrade = '';

    // Touch browsers can synthesize :hover after release and delay :active until the tap is over.
    // Observe the press without capturing the pointer or interfering with native scrolling and clicks.
    function bindTouchFeedback() {
        let press = null;
        const root = document.documentElement;
        const options = { capture: true, passive: true };
        function release(cancelled = false) {
            if (!press) return;
            if (cancelled) root.setAttribute('data-home-touch', 'cancelled');
            press.control.removeAttribute('data-home-pressed');
            press = null;
        }
        function useMouse() {
            if (root.hasAttribute('data-home-touch')) root.removeAttribute('data-home-touch');
        }
        window.addEventListener('pointerdown', event => {
            release();
            if (event.pointerType === 'mouse') { useMouse(); return; }
            root.setAttribute('data-home-touch', '');
            if (!event.isPrimary || event.button !== 0) return;
            const control = event.target.closest?.('button, a, summary, .prefs-hover');
            if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;
            press = { control, id: event.pointerId, x: event.clientX, y: event.clientY };
            control.setAttribute('data-home-pressed', '');
        }, options);
        window.addEventListener('pointermove', event => {
            if (event.pointerType === 'mouse') { useMouse(); return; }
            if (event.pointerId === press?.id && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) release(true);
        }, options);
        for (const type of ['pointerup', 'pointercancel']) {
            window.addEventListener(type, event => { if (event.pointerId === press?.id) release(type === 'pointercancel'); }, options);
        }
        for (const type of ['scroll', 'contextmenu']) window.addEventListener(type, () => release(true), options);
        for (const type of ['blur', 'pagehide']) window.addEventListener(type, () => release(true));
    }
    bindTouchFeedback();

    function initHomeSearch() {
        const dialog = document.getElementById('homeSearchDialog');
        if (!dialog) return;
        const openButton = document.getElementById('homeSearchOpen');
        const input = dialog.querySelector('input');
        let pendingClose = null;

        function dismiss(clearInput = false) {
            if (!dialog.open || pendingClose) return;
            function finish() {
                if (pendingClose !== finish) return;
                pendingClose = null;
                if (clearInput) input.value = '';
                dialog.close();
                dialog.removeAttribute('data-closing');
            }

            // Keep the results, backdrop and native focus trap together until the fade ends.
            pendingClose = finish;
            dialog.setAttribute('data-closing', '');
            const fade = dialog.getAnimations?.().find(animation => animation.transitionProperty === 'opacity');
            if (fade) fade.finished.then(finish, finish);
            else finish();
        }

        openButton.addEventListener('click', () => {
            pendingClose = null;
            dialog.removeAttribute('data-closing');
            if (!dialog.open) dialog.showModal();
            input.focus();
            input.select();
        });
        document.getElementById('homeSearchClose').addEventListener('click', () => dismiss());
        dialog.addEventListener('click', event => {
            if (event.target !== dialog) return;
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
        });
        function cancel(event) {
            event.preventDefault();
            dismiss(true);
        }
        dialog.addEventListener('cancel', cancel);
        dialog.addEventListener('keydown', event => { if (event.key === 'Escape') cancel(event); });
        dialog.addEventListener('close', () => {
            if (!dialog.open) openButton.focus({ preventScroll: true });
        });
    }
    initHomeSearch();

    function refreshReadingLinks(container, changedKey) {
        for (const card of container.querySelectorAll('a.subject-card[href]')) {
            const current = card.getAttribute('href');
            const page = /^([a-z0-9-]+\.html)(?:\?resume=1#[^#]*)?$/.exec(current)?.[1];
            if (!page) continue;
            const key = 'almanion.reading.' + page;
            if (changedKey && changedKey !== key) continue;
            let href = page;
            try {
                const place = JSON.parse(localStorage.getItem(key));
                if (typeof place?.topic === 'string' && place.topic.trim()) {
                    href += '?resume=1#' + encodeURIComponent(place.topic);
                }
            } catch (_) { /* Use the subject's first page when its progress cannot be read. */ }
            if (href !== current) card.setAttribute('href', href);
        }
    }

    refreshReadingLinks(document);
    const shortcuts = document.getElementById('homeQuickGrid');
    if (shortcuts) {
        new MutationObserver(() => refreshReadingLinks(shortcuts)).observe(shortcuts, { childList: true });
    }
    window.addEventListener('pageshow', event => {
        if (event.persisted) refreshReadingLinks(document);
    });
    window.addEventListener('storage', event => {
        if (event.key === null || event.key.startsWith('almanion.reading.')) refreshReadingLinks(document, event.key);
    });

    const wordmark = document.getElementById('homeWordmark');
    if (wordmark) {
        let presses = 0;
        let lastPress = 0;
        wordmark.addEventListener('click', function () {
            const now = performance.now();
            presses = now - lastPress <= 650 ? presses + 1 : 1;
            lastPress = now;
            if (presses === 3) {
                presses = 0;
                window.location.assign('forecast.html');
            }
        });
        wordmark.addEventListener('blur', function () { presses = 0; });
        wordmark.addEventListener('keydown', function (event) {
            if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
        });
    }

    // Keep visual, reading and keyboard order aligned at each breakpoint.
    // This runs before the account scripts, not after idle personalization.
    var mobileLayout = window.matchMedia('(max-width: 768px)');
    var contentGrid = document.querySelector('.home-content-grid');
    var subjectsSection = document.querySelector('.subjects-section');
    var quickSection = document.querySelector('.home-quick-section');
    var dailySection = document.getElementById('homeDailyDuty');
    function orderHomeSections() {
        if (!contentGrid || !subjectsSection || !quickSection) return;
        var focused = document.activeElement;
        if (contentGrid.firstElementChild !== subjectsSection) contentGrid.prepend(subjectsSection);
        // Shortcuts stay above today's duty and the directory at every width.
        // Keep the DOM order stable too, including when the dated card is hidden.
        var quickAnchor = dailySection || contentGrid;
        if (quickSection.nextElementSibling !== quickAnchor) quickAnchor.before(quickSection);
        if (focused && focused !== document.activeElement && focused !== document.body) focused.focus({ preventScroll: true });
    }
    orderHomeSections();
    mobileLayout.addEventListener('change', orderHomeSections);

    function readSettings() {
        try { return JSON.parse(localStorage.getItem('siteSettings') || '{}') || {}; }
        catch (_) { return {}; }
    }

    function motionAllowed() {
        if (readSettings().animationLevel === 'off') return false;
        return !(typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function panelFor(grade) {
        return panels.find(function (panel) { return panel.dataset.gradePanel === grade; }) || null;
    }

    function finishInitialEntrance() {
        if (initialEntranceTimer) window.clearTimeout(initialEntranceTimer);
        initialEntranceTimer = 0;
        document.body.classList.remove('home-motion-initial');
    }

    function cancelExtraAnimation() {
        if (!extraAnimation) return;
        extraAnimation.cancel();
        extraAnimation = null;
    }

    function visibleExtraTop() {
        if (!extraSection) return null;
        var rect = extraSection.getBoundingClientRect();
        var margin = 180;
        if (rect.top > window.innerHeight + margin || rect.bottom < -margin) return null;
        return rect.top;
    }

    function glideExtraSection(previousTop) {
        if (previousTop === null || !extraSection || !motionAllowed()
            || typeof extraSection.animate !== 'function') return;
        var nextRect = extraSection.getBoundingClientRect();
        var nextTop = nextRect.top;
        var delta = previousTop - nextTop;
        var margin = 180;
        var maxGlide = Math.max(160, window.innerHeight * 0.28);
        if (nextRect.top > window.innerHeight + margin || nextRect.bottom < -margin
            || Math.abs(delta) > maxGlide) return;
        if (Math.abs(delta) < 1) return;
        var animation = extraSection.animate([
            { transform: 'translateY(' + delta + 'px)' },
            { transform: 'translateY(0)' }
        ], {
            duration: document.body.classList.contains('animations-medium') ? 150 : 210,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
        });
        extraAnimation = animation;
        animation.addEventListener('finish', function () {
            if (extraAnimation === animation) extraAnimation = null;
        }, { once: true });
        animation.addEventListener('cancel', function () {
            if (extraAnimation === animation) extraAnimation = null;
        }, { once: true });
    }

    function flushGradeVisuals() {
        layoutFrame = 0;
        var previousTop = layoutStartTop;
        layoutStartGrade = '';
        layoutStartTop = null;
        glideExtraSection(previousTop);
    }

    function prepareGradeVisuals(nextGrade) {
        if (!motionAllowed()) {
            if (layoutFrame) window.cancelAnimationFrame(layoutFrame);
            layoutFrame = 0;
            layoutStartGrade = '';
            layoutStartTop = null;
            cancelExtraAnimation();
            document.body.style.setProperty('--home-grade-shift', '0px');
            return;
        }

        if (!layoutFrame) {
            layoutStartGrade = currentGrade;
            layoutStartTop = visibleExtraTop();
            cancelExtraAnimation();
            layoutFrame = window.requestAnimationFrame(flushGradeVisuals);
        }

        var nextIndex = tabs.findIndex(function (tab) { return tab.dataset.grade === nextGrade; });
        var startIndex = tabs.findIndex(function (tab) { return tab.dataset.grade === (layoutStartGrade || nextGrade); });
        var direction = nextIndex < startIndex ? -1 : 1;
        var shift = document.body.classList.contains('animations-medium') ? 0 : direction * 4;
        document.body.style.setProperty('--home-grade-shift', shift + 'px');
    }

    function selectGrade(grade, options) {
        var target = panelFor(grade);
        if (!target) return;
        var settings = options || {};
        if (settings.animate) finishInitialEntrance();
        if (grade === currentGrade) return;
        if (settings.animate) prepareGradeVisuals(grade);

        tabs.forEach(function (tab) {
            var active = tab.dataset.grade === grade;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
            tab.tabIndex = active ? 0 : -1;
        });

        panels.forEach(function (panel) {
            panel.hidden = panel !== target;
            if (panel === target && settings.animate && motionAllowed()) panel.dataset.gradeEntered = 'true';
            else delete panel.dataset.gradeEntered;
        });

        if (tabList) tabList.dataset.activeGrade = grade;

        currentGrade = grade;
        try { localStorage.setItem('homeGrade', grade); } catch (_) { /* storage may be unavailable */ }
    }

    function finishGradeEntrance(event) {
        if (event.target === event.currentTarget && event.animationName === 'almanion-element-in') {
            delete event.currentTarget.dataset.gradeEntered;
        }
    }
    panels.forEach(function (panel) {
        panel.addEventListener('animationend', finishGradeEntrance);
        panel.addEventListener('animationcancel', finishGradeEntrance);
    });

    function moveTab(from, offset) {
        var index = tabs.indexOf(from);
        if (index < 0) return;
        var next = tabs[(index + offset + tabs.length) % tabs.length];
        next.focus();
        selectGrade(next.dataset.grade, { animate: true });
    }

    tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            selectGrade(tab.dataset.grade, { animate: true });
        });
        tab.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                moveTab(tab, -1);
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                moveTab(tab, 1);
            } else if (event.key === 'Home') {
                event.preventDefault();
                tabs[0].focus();
                selectGrade(tabs[0].dataset.grade, { animate: true });
            } else if (event.key === 'End') {
                event.preventDefault();
                tabs[tabs.length - 1].focus();
                selectGrade(tabs[tabs.length - 1].dataset.grade, { animate: true });
            }
        });
    });

    var savedGrade = '';
    try { savedGrade = localStorage.getItem('homeGrade') || ''; } catch (_) { /* ignore */ }
    selectGrade(panelFor(savedGrade) ? savedGrade : '10', { animate: false });
    window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
            if (tabList) tabList.classList.add('home-tabs-ready');
        });
    });
    initialEntranceTimer = window.setTimeout(finishInitialEntrance, 320);
}());
