(function () {
    'use strict';

    const state = {
        active: false,
        feed: false,
        feedTopics: [],
        feedFrame: 0,
        releaseLayoutAnchor: null,
        index: 0,
        topics: [],
        sections: [],
        anchor: null,
        toolbar: null,
        controls: null,
        headingObserver: null,
        footer: null,
        rapidTimer: 0,
        lastNavigationAt: -Infinity,
        sidebarLinks: new Map(),
        activeSidebarLink: null,
        swipe: null
    };

    function arrowIcon(path) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>';
    }
    const ICON_LEFT = arrowIcon('m15 18-6-6 6-6');
    const ICON_RIGHT = arrowIcon('m9 18 6-6-6-6');
    const SWIPE_BLOCK_SELECTOR = 'a, button, input, textarea, select, option, label, [contenteditable="true"], img, figure, table, pre, code, .katex-display, .chem-table-wrap, .table-wrapper, [data-no-reader-swipe]';

    function initExperimentalReader() {
        const main = document.querySelector('.main-content');
        if (!main || document.body.classList.contains('matcenter-page')) return;

        state.topics = Array.from(main.querySelectorAll('.content-section > .topic[id]'));
        if (state.topics.length < 2) return;

        state.sections = Array.from(new Set(state.topics.map(topic => topic.closest('.content-section'))));
        document.querySelectorAll('.nav-link[href^="#"]').forEach(link => {
            const id = decodeURIComponent(link.getAttribute('href').slice(1));
            if (id) state.sidebarLinks.set(id, link);
        });
        buildReaderUi(main);
        if (location.pathname.split('/').pop() === 'likbez.html') buildCourseSwitcher();
        const titleButton = state.toolbar.querySelector('.exp-reader-topic');
        titleButton.addEventListener('click', () => {
            if (window.innerWidth <= 768) {
                openMobileMenu(titleButton);
                revealCurrentNav(document.getElementById('sidebar'), true);
            } else expandSidebar(titleButton);
        });
        bindReaderEvents(main);

        window.experimentalReader = {
            isActive: () => state.active,
            goToId,
            revealElement
        };

        syncExperimentalReader();
    }

    function buildReaderUi(main) {
        const anchor = document.createElement('span');
        anchor.className = 'exp-reader-anchor';
        anchor.setAttribute('aria-hidden', 'true');

        const toolbar = document.createElement('nav');
        toolbar.className = 'exp-reader-toolbar';
        toolbar.hidden = true;
        toolbar.setAttribute('aria-label', 'Навигация по разделам конспекта');
        toolbar.innerHTML = `
            <button class="exp-reader-arrow" type="button" data-reader-action="prev" aria-label="Предыдущий раздел">
                ${ICON_LEFT}
            </button>
            <div class="exp-reader-status" aria-live="polite">
                <div class="exp-reader-status-line">
                    <span class="exp-reader-part"></span>
                    <button type="button" class="exp-reader-topic" aria-controls="sidebar" aria-expanded="false"></button>
                    <span class="exp-reader-count"></span>
                </div>
                <div class="exp-reader-progress" role="progressbar" aria-label="Прогресс по подразделам текущего раздела" aria-valuemin="1">
                    <span></span>
                </div>
            </div>
            <button class="exp-reader-arrow" type="button" data-reader-action="next" aria-label="Следующий раздел">
                ${ICON_RIGHT}
            </button>`;

        const footer = document.createElement('nav');
        footer.className = 'exp-reader-footer';
        footer.hidden = true;
        footer.setAttribute('aria-label', 'Переход между разделами конспекта');
        footer.innerHTML = `
            <button class="exp-reader-footer-button exp-reader-footer-prev" type="button" data-reader-action="prev">
                ${ICON_LEFT}
                <span><small>Назад</small><strong></strong></span>
            </button>
            <button class="exp-reader-footer-button exp-reader-footer-next" type="button" data-reader-action="next">
                <span><small>Далее</small><strong></strong></span>
                ${ICON_RIGHT}
            </button>`;

        main.insertBefore(anchor, state.sections[0]);
        const controls = document.createElement('div');
        controls.className = 'note-reader-controls';
        controls.appendChild(toolbar);
        const filter = main.querySelector(':scope > .note-filter');
        if (filter) controls.appendChild(filter);
        main.insertBefore(controls, state.sections[0]);
        const pageFooter = main.querySelector(':scope > .page-footer');
        main.insertBefore(footer, pageFooter || null);

        state.anchor = anchor;
        state.toolbar = toolbar;
        state.controls = controls;
        state.footer = footer;
    }

    function buildCourseSwitcher() {
        const label = document.createElement('label');
        label.className = 'reader-course-switch';
        label.dataset.printExclude = 'true';
        label.append('Курс');
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Курс ликбеза');
        const firstTopics = state.sections.map(section => section.querySelector(':scope > .topic[id]'));
        firstTopics.forEach(topic => select.add(new Option(getPartTitle(topic).replace(/^\d+\.\s*/, ''), topic.id)));
        select.addEventListener('change', () => goToId(select.value, { source: 'course' }));
        label.append(select);
        state.anchor.before(label);
        state.courseSelect = select;
    }

    function bindReaderEvents(main) {
        [state.toolbar, state.footer].forEach(controls => {
            controls.addEventListener('click', event => {
                const button = event.target.closest('[data-reader-action]');
                if (!button || button.disabled) return;
                const delta = button.dataset.readerAction === 'next' ? 1 : -1;
                goToIndex(adjacentIndex(delta), { source: 'controls' });
            });
        });

        window.addEventListener('experimental-mode-changed', syncExperimentalReader);
        window.addEventListener('almanion-block-style-changed', watchTopicHeading);
        if ('ResizeObserver' in window) {
            new ResizeObserver(() => {
                if (document.body.hasAttribute('data-quiet-blocks')) watchTopicHeading();
            }).observe(state.controls);
        }
        window.addEventListener('popstate', restoreLocation);
        window.addEventListener('almanion:note-filter-changed', event => {
            if (!state.active) return;
            if (state.feed) state.feedTopics = state.topics.filter(hasContent);
            const explicit = event.detail?.userChange;
            if (explicit) state.cancelPull();
            if (!hasContent(state.topics[state.index]) && (explicit || !new URLSearchParams(location.search).has('find'))) {
                const next = adjacentIndex(1);
                const nearest = next < 0 ? adjacentIndex(-1) : next;
                if (nearest >= 0) { goToIndex(nearest, { animate: false }); return; }
            }
            updateReaderUi();
        });

        document.addEventListener('keydown', event => {
            if (!state.active || event.altKey || event.ctrlKey || event.metaKey) return;
            if (event.target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
            if (document.querySelector('.settings-modal:not(.hidden), .auth-overlay:not(.hidden), .lightbox-overlay.open')) return;

            if (event.key === 'ArrowRight') {
                event.preventDefault();
                goToIndex(adjacentIndex(1), { source: 'keyboard', rapid: event.repeat });
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                goToIndex(adjacentIndex(-1), { source: 'keyboard', rapid: event.repeat });
            }
        });

        main.addEventListener('pointerdown', onPointerDown, { passive: true });
        main.addEventListener('pointermove', onPointerMove, { passive: false });
        main.addEventListener('pointerup', onPointerEnd, { passive: true });
        main.addEventListener('pointercancel', cancelSwipe, { passive: true });
        bindBottomPull(main);
    }

    function createPullPreview(main) {
        const preview = document.createElement('div');
        preview.className = 'reader-pull-preview';
        preview.hidden = true;
        preview.setAttribute('aria-hidden', 'true'); // The next button already names the destination.
        preview.dataset.printExclude = 'true';
        const title = document.createElement('strong');
        preview.append(title);
        state.footer.after(preview);

        let origin = 0;
        let travel = 0;
        let topic = null;
        let closeTimer;

        function hide() {
            if (!topic) return;
            window.clearTimeout(closeTimer);
            preview.hidden = true;
            preview.removeAttribute('style');
            main.classList.remove('reader-pulling', 'reader-pull-motion', 'reader-pull-returning');
            topic.style.removeProperty('--pull-stretch');
            topic = null;
        }

        function open() {
            hide();
            const page = document.scrollingElement;
            origin = Math.min(page.scrollTop, page.scrollHeight - page.clientHeight);
            title.textContent = getTopicTitle(state.topics[adjacentIndex(1)]);
            topic = state.topics[state.index];
            preview.hidden = false;
            main.classList.add('reader-pulling');
            main.classList.toggle('reader-pull-motion', document.documentElement.dataset.pageMotion !== 'off'
                && !matchMedia('(prefers-reduced-motion: reduce)').matches);
            // Start the reveal at the viewport edge even when the entire topic fits on a tablet.
            const inset = parseFloat(getComputedStyle(main).paddingBottom) || 0;
            const space = Math.max(0, page.clientHeight - inset - preview.getBoundingClientRect().top);
            preview.style.setProperty('--pull-space', space + 'px');
            travel = Math.max(96, title.offsetHeight + 18);
        }

        function draw(progress, wheel) {
            if (!topic || main.classList.contains('reader-pull-returning')) open();
            // Resistance increases as the pull approaches the threshold.
            const distance = Math.round(travel * progress * (1.7 - 0.7 * progress));
            preview.style.setProperty('--pull-distance', distance + 'px');
            preview.style.setProperty('--pull-progress', progress);
            topic.style.setProperty('--pull-stretch', 1 + 0.014 * progress);
            const smooth = wheel && main.classList.contains('reader-pull-motion');
            window.scrollTo({ top: origin + distance, behavior: smooth ? 'smooth' : 'instant' });
        }

        function release() {
            if (!topic || main.classList.contains('reader-pull-returning')) return;
            main.classList.add('reader-pull-returning');
            preview.style.setProperty('--pull-distance', '0px');
            preview.style.setProperty('--pull-progress', '0');
            topic.style.removeProperty('--pull-stretch');
            // Collapsing the scroll range returns the page to its original position.
            closeTimer = window.setTimeout(hide, 300);
        }
        return { draw, release, hide };
    }

    function bindBottomPull(main) {
        const threshold = 250;
        const wheelPause = 240;
        const preview = createPullPreview(main);
        let touch = null;
        let consumeTouch = false;
        let wheelDistance = 0;
        let lastWheel = -Infinity;
        let wheelMode = 'scroll';
        let wheelTimer;

        function atBottom() {
            const page = document.scrollingElement;
            return page && page.scrollHeight - page.scrollTop - page.clientHeight <= 4;
        }

        function canPull() {
            return state.active && !state.feed && adjacentIndex(1) >= 0
                && (window.visualViewport?.scale || 1) <= 1.01 && !window.getSelection()?.toString()
                && !document.body.classList.contains('sidebar-open')
                && !document.querySelector('dialog[open], .note-filter[open], .auth-overlay:not(.hidden), .settings-modal:not(.hidden), .lightbox-overlay.open');
        }

        function eligibleTarget(target) {
            if (target.closest(SWIPE_BLOCK_SELECTOR) && !target.closest('.exp-reader-footer-button')) return false;
            for (let el = target; el && el !== main; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return false;
            }
            return true;
        }

        function move(distance, wheel) {
            if (distance < threshold) {
                preview.draw(distance / threshold, wheel);
                return false;
            }
            return goToIndex(adjacentIndex(1), { source: 'pull' });
        }

        function reset() {
            touch = null;
            wheelDistance = 0;
            wheelMode = 'scroll';
            window.clearTimeout(wheelTimer);
            preview.hide();
        }
        state.cancelPull = reset;
        for (const type of ['almanion:topic-visible', 'pagehide', 'orientationchange']) {
            window.addEventListener(type, reset);
        }

        main.addEventListener('touchstart', event => {
            main.removeEventListener('touchmove', onTouchMove);
            reset();
            consumeTouch = false;
            if (event.touches.length !== 1 || !atBottom() || !canPull() || !eligibleTarget(event.target)) return;
            const finger = event.touches[0];
            touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY, pulling: false };
            main.addEventListener('touchmove', onTouchMove, { passive: false });
        }, { passive: true });

        function onTouchMove(event) {
            if (consumeTouch && event.touches.length === 1) {
                if (event.cancelable) event.preventDefault();
                return;
            }
            if (!touch) return;
            const finger = event.touches[0];
            if (event.touches.length !== 1 || finger.identifier !== touch.id || !canPull()) return reset();
            const up = touch.y - finger.clientY;
            const across = Math.abs(touch.x - finger.clientX);
            if (up < -8 || (across > 12 && across * 1.5 > up)) return reset();
            if (!touch.pulling) {
                if (up < 8) return;
                // Even a single coalesced move must reveal the title before it can turn the page.
                touch.offset = Math.max(0, up - threshold * 0.8);
            }
            if (!event.cancelable) return reset();
            event.preventDefault();
            touch.pulling = true;
            consumeTouch = move(Math.max(0, up - touch.offset));
        }

        function finishTouch(event) {
            main.removeEventListener('touchmove', onTouchMove);
            if ((consumeTouch || touch?.pulling) && event.cancelable) event.preventDefault();
            if (event.type === 'touchend' && touch?.pulling && !event.touches.length && canPull()) {
                const finger = event.changedTouches[0];
                const up = touch.y - finger.clientY;
                const reached = up - touch.offset >= threshold && up > Math.abs(touch.x - finger.clientX) * 1.5;
                if (finger.identifier === touch.id && reached) move(threshold);
            }
            touch = null;
            consumeTouch = false;
            preview.release();
        }
        main.addEventListener('touchend', finishTouch, { passive: false });
        main.addEventListener('touchcancel', finishTouch, { passive: false });

        main.addEventListener('wheel', event => {
            const now = performance.now();
            if (now - lastWheel > wheelPause) wheelMode = wheelDistance || atBottom() ? 'pull' : 'scroll';
            lastWheel = now;
            const modified = event.ctrlKey || event.shiftKey || event.altKey || event.metaKey;
            if (modified || event.deltaY <= 0 || Math.abs(event.deltaX) > event.deltaY || !event.cancelable) {
                wheelMode = 'scroll';
                if (wheelDistance) reset();
                return;
            }
            // Momentum from reaching the bottom or turning a page is still the original scroll.
            if (wheelMode === 'turned') {
                event.preventDefault();
                return;
            }
            if (wheelMode !== 'pull' || touch || !canPull()) return;
            if (!wheelDistance && (!atBottom() || !eligibleTarget(event.target))) {
                wheelMode = 'scroll';
                return;
            }
            event.preventDefault();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
            wheelDistance += Math.min(event.deltaY * unit, 50);
            window.clearTimeout(wheelTimer);
            if (move(wheelDistance, true)) {
                wheelMode = 'turned';
                lastWheel = performance.now();
            } else {
                wheelTimer = window.setTimeout(() => {
                    wheelDistance = 0;
                    preview.release();
                }, 1200);
            }
        }, { passive: false });
    }

    function syncExperimentalReader() {
        const feed = document.body.dataset.readerLayout === 'feed';
        if (!state.active) {
            state.feed = feed;
            activateReader();
            return;
        }
        if (state.feed === feed) return;
        state.releaseLayoutAnchor?.();
        if (state.feed) trackFeedPosition();
        const topic = state.topics[state.index];
        const oldTop = topic.getBoundingClientRect().top;
        state.cancelPull();
        cancelSwipe();
        state.feed = feed;
        document.body.classList.toggle('exp-reader-feed', feed);
        positions.clear();
        applyTopicVisibility();
        prepareTopic(topic);
        updateReaderUi();
        if (oldTop < window.innerHeight) {
            anchorLayoutChange(topic, oldTop);
        }
    }

    // Images and typeset formulas above the open topic acquire their real height
    // after the feed becomes visible. Keep the same line in view until it settles.
    function anchorLayoutChange(topic, top) {
        const controller = new AbortController();
        const observer = new ResizeObserver(align);
        let stableTimer;
        let afterCloseFrame;
        function release() {
            cancelAnimationFrame(afterCloseFrame);
            observer.disconnect();
            controller.abort();
            clearTimeout(stableTimer);
            state.releaseLayoutAnchor = null;
        }
        function align() {
            const delta = topic.getBoundingClientRect().top - top;
            if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
            clearTimeout(stableTimer);
            if (!document.querySelector('#settingsModal[aria-hidden="false"]')) stableTimer = setTimeout(release, 500);
        }
        state.releaseLayoutAnchor = release;
        for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
            window.addEventListener(type, event => {
                if (!event.target.closest?.('#settingsModal')) release();
            }, { capture: true, passive: true, signal: controller.signal });
        }
        // WebKit restores the viewport after the sheet relinquishes focus.
        window.addEventListener('almanion-settings-closed', () => {
            afterCloseFrame = requestAnimationFrame(align);
        }, { once: true, signal: controller.signal });
        observer.observe(topic.closest('main') || topic.parentElement);
        align();
    }

    function trackFeedPosition() {
        if (!state.feed || !state.feedTopics.length || state.releaseLayoutAnchor) return;
        const line = Math.max(0, state.controls.getBoundingClientRect().bottom) + 24;
        let low = 0;
        let high = state.feedTopics.length - 1;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (state.feedTopics[mid].getBoundingClientRect().top <= line) low = mid;
            else high = mid - 1;
        }
        const index = state.topics.indexOf(state.feedTopics[low]);
        if (index === state.index) return;
        const previous = state.index;
        writeLocation(state.topics[index].id, { source: 'scroll' });
        state.index = index;
        applyTopicVisibility(previous);
        prepareTopic(state.topics[index]);
        updateReaderUi();
    }

    function activateReader() {
        state.active = true;
        history.scrollRestoration = 'manual';
        state.toolbar.hidden = false;
        state.footer.hidden = false;
        document.body.classList.add('exp-reader-active');
        document.body.classList.toggle('exp-reader-feed', state.feed);

        const hashId = decodeURIComponent(window.location.hash.slice(1));
        const hashTarget = document.getElementById(hashId);
        const hashIndex = state.topics.indexOf(hashTarget?.closest('.topic'));
        state.index = hashIndex >= 0 ? hashIndex : 0;
        applyTopicVisibility();
        prepareTopic(state.topics[state.index]);
        updateReaderUi();

        if (history.state?.readerPlace) restoreLocation();
        else if (hashIndex >= 0) goToId(hashId, { animate: false, updateHash: false });
    }

    function goToId(id, options) {
        const target = document.getElementById(id);
        const index = state.topics.indexOf(target?.closest('.topic'));
        if (index < 0) return false;
        const settings = { scroll: true, updateHash: true, ...(options || {}) };
        const nested = target !== state.topics[index];
        if (!goToIndex(index, { ...settings, targetId: id, scroll: !nested && settings.scroll })) return false;
        if (nested && settings.scroll) {
            const offset = state.controls.getBoundingClientRect().height + 16;
            window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset), behavior: 'auto' });
        }
        return true;
    }

    function revealElement(element, options) {
        if (!state.active || !element) return false;
        const topic = element.closest('.topic');
        if (!topic) return false;
        const index = state.topics.indexOf(topic);
        if (index < 0) return false;
        return goToIndex(index, {
            animate: false,
            scroll: false,
            updateHash: true,
            ...(options || {})
        });
    }

    function goToIndex(nextIndex, options) {
        if (!state.active) return false;
        if (nextIndex < 0 || nextIndex >= state.topics.length) return false;
        state.releaseLayoutAnchor?.();

        const settings = {
            animate: true,
            scroll: true,
            updateHash: true,
            ...(options || {})
        };

        if (settings.updateHash) writeLocation(settings.targetId || state.topics[nextIndex].id, settings);
        if (nextIndex === state.index) {
            if (settings.scroll) scrollToReader();
            updateReaderUi();
            return true;
        }

        const previousIndex = state.index;
        const direction = nextIndex > previousIndex ? 'next' : 'prev';
        const entrance = settings.source === 'pull' ? 'pull' : direction;
        const now = performance.now();
        const rapid = !!settings.rapid
            || now - state.lastNavigationAt < 150;
        state.lastNavigationAt = now;

        setRapidNavigationState(rapid);
        const readerScrollTop = settings.scroll ? getReaderScrollTop(nextIndex) : null;
        const step = ['keyboard', 'controls', 'swipe', 'pull'].includes(settings.source);
        state.index = nextIndex;
        applyTopicVisibility(previousIndex);
        prepareTopic(state.topics[nextIndex], settings.animate && step && !rapid ? entrance : null);
        updateReaderUi();
        if (readerScrollTop !== null) scrollToReader(readerScrollTop);
        return true;
    }

    function setRapidNavigationState(rapid) {
        window.clearTimeout(state.rapidTimer);
        if (!rapid) {
            document.body.classList.remove('exp-reader-rapid');
            state.toolbar.querySelector('.exp-reader-status').setAttribute('aria-live', 'polite');
            return;
        }

        document.body.classList.add('exp-reader-rapid');
        state.toolbar.querySelector('.exp-reader-status').setAttribute('aria-live', 'off');
        state.rapidTimer = window.setTimeout(() => {
            document.body.classList.remove('exp-reader-rapid');
            state.toolbar.querySelector('.exp-reader-status').setAttribute('aria-live', 'polite');
            state.rapidTimer = 0;
        }, 160);
    }

    function markReaderElement(element, currentClass, current) {
        const hidden = !state.feed && !current;
        element.classList.toggle(currentClass, current);
        element.setAttribute('aria-hidden', String(hidden));
        if ('inert' in element) element.inert = hidden;
    }

    function applyTopicVisibility(previousIndex) {
        const current = state.topics[state.index];
        const section = current.closest('.content-section');
        const topicClass = 'exp-reader-current';
        const sectionClass = 'exp-reader-section-current';
        if (Number.isInteger(previousIndex)) {
            const previous = state.topics[previousIndex];
            const previousSection = previous.closest('.content-section');
            markReaderElement(previous, topicClass, false);
            markReaderElement(current, topicClass, true);
            if (section !== previousSection) {
                markReaderElement(previousSection, sectionClass, false);
                markReaderElement(section, sectionClass, true);
            }
            return;
        }

        state.feedTopics = state.feed ? state.topics.filter(hasContent) : [];
        state.sections.forEach(item => markReaderElement(item, sectionClass, item === section));
        state.topics.forEach(item => markReaderElement(item, topicClass, item === current));
    }

    function prepareTopic(topic, entrance = null) {
        if (!topic) return;
        if (window.AlmanionMath) window.AlmanionMath.render(topic);
        window.dispatchEvent(new CustomEvent('almanion:topic-visible', {
            detail: { topic, entrance }
        }));

        // Warm only the adjacent topic; keep the initial page render lazy.
        const next = state.topics[adjacentIndex(1)];
        if (!next || !window.AlmanionMath) return;
        const warm = () => window.AlmanionMath?.render(next);
        if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1200 });
        else window.setTimeout(warm, 160);
    }

    function hasContent(topic) {
        return !topic.hasAttribute('data-note-filter-empty');
    }

    function adjacentIndex(direction) {
        for (let i = state.index + direction; i >= 0 && i < state.topics.length; i += direction) {
            if (hasContent(state.topics[i])) return i;
        }
        return -1;
    }

    function updateReaderUi() {
        const current = state.topics[state.index];
        if (state.courseSelect) state.courseSelect.selectedIndex = state.sections.indexOf(current.parentElement);
        const part = getPartTitle(current);
        const sectionTopics = state.topics.filter(topic => topic.parentElement === current.parentElement && hasContent(topic));
        const currentNumber = sectionTopics.indexOf(current) + 1;
        const total = sectionTopics.length;
        const percent = total ? `${(currentNumber / total) * 100}%` : '0%';
        const previous = adjacentIndex(-1), next = adjacentIndex(1);
        const atEnd = next < 0;

        document.body.classList.toggle('exp-reader-at-start', previous < 0);
        document.body.classList.toggle('exp-reader-at-end', atEnd);

        state.toolbar.querySelector('.exp-reader-part').textContent = part;
        watchTopicHeading();
        state.toolbar.querySelector('.exp-reader-count').textContent = `${currentNumber} / ${total}`;

        const progress = state.toolbar.querySelector('.exp-reader-progress');
        progress.hidden = !total || !currentNumber;
        progress.setAttribute('aria-valuemax', String(total));
        progress.setAttribute('aria-valuenow', String(currentNumber));
        progress.setAttribute('aria-valuetext', `Подраздел ${currentNumber} из ${total}`);
        progress.querySelector('span').style.width = percent;

        updateControlState(state.toolbar, 'prev', previous < 0);
        updateControlState(state.toolbar, 'next', atEnd);
        updateFooterButton('prev', previous, 'Начало конспекта');
        updateFooterButton('next', next, 'Конец конспекта');
        syncSidebarLink(current.id);
    }

    function watchTopicHeading() {
        state.headingObserver?.disconnect();
        const current = state.topics[state.index];
        if (!state.toolbar || !current) return;
        const entry = state.toolbar.querySelector('.exp-reader-topic');
        const topic = getTopicTitle(current);
        entry.textContent = topic;
        const quiet = document.body.hasAttribute('data-quiet-blocks');
        const section = quiet ? getPartTitle(current).replace(/^\d+\.\s+/, '') : '';
        entry.title = 'Открыть оглавление · ' + (section && section !== topic ? section + ' · ' : '') + topic;
        entry.setAttribute('aria-label', entry.title);
        if (!quiet || !('IntersectionObserver' in window)) return;
        const heading = current.querySelector('.topic-title');
        if (!heading) return;
        const inset = Math.ceil(state.controls.getBoundingClientRect().height + (parseFloat(getComputedStyle(state.controls).top) || 0));
        state.headingObserver = new IntersectionObserver(([record], observer) => {
            if (observer === state.headingObserver && document.body.hasAttribute('data-quiet-blocks')) {
                entry.textContent = record.isIntersecting ? section : topic;
            }
        }, { rootMargin: '-' + Math.max(0, inset) + 'px 0px 0px' });
        state.headingObserver.observe(heading);
    }

    function updateControlState(container, action, disabled) {
        const button = container.querySelector(`[data-reader-action="${action}"]`);
        button.disabled = disabled;
        button.setAttribute('aria-disabled', String(disabled));
    }

    function updateFooterButton(action, targetIndex, edgeLabel) {
        const button = state.footer.querySelector(`[data-reader-action="${action}"]`);
        const valid = targetIndex >= 0 && targetIndex < state.topics.length;
        button.disabled = !valid;
        button.setAttribute('aria-disabled', String(!valid));
        button.querySelector('strong').textContent = valid
            ? getTopicTitle(state.topics[targetIndex])
            : edgeLabel;
    }

    function getPartTitle(topic) {
        const section = topic.closest('.content-section');
        if (!section) return 'Конспект';
        const title = Array.from(section.children).find(child => child.classList.contains('part-title'));
        return title ? normalizeText(title.textContent) : 'Конспект';
    }

    function getTopicTitle(topic) {
        const title = topic.querySelector('.topic-title');
        return title ? normalizeText(title.textContent) : topic.id;
    }

    function normalizeText(value) {
        return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function syncSidebarLink(id) {
        if (state.activeSidebarLink) {
            state.activeSidebarLink.classList.remove('active');
            state.activeSidebarLink.removeAttribute('aria-current');
        }
        const nextLink = state.sidebarLinks.get(id) || null;
        if (nextLink) {
            nextLink.classList.add('active');
            nextLink.setAttribute('aria-current', 'location');
        }
        state.activeSidebarLink = nextLink;
        if (nextLink && window.innerWidth > 1050 && typeof revealCurrentNav === 'function') revealCurrentNav(nextLink.closest('.sidebar'));
    }

    // Each explicit choice owns a history entry. Ordinary page turns update that entry.
    const positions = new Map();
    function writeLocation(id, options) {
        const url = new URL(location.href);
        if (decodeURIComponent(url.hash.slice(1)) !== id) {
            url.searchParams.delete('resume'); url.searchParams.delete('block');
        }
        url.hash = id;
        if (location.protocol !== 'file:') {
            if (options.find) url.searchParams.set('find', options.find);
            else url.searchParams.delete('find');
        }
        if (url.href === location.href) return;
        const explicit = ['sidebar', 'search', 'course'].includes(options.source);
        if (explicit) {
            const place = { id: state.topics[state.index].id, y: scrollY, key: history.state?.readerPlace?.key };
            history.replaceState({ ...history.state, readerPlace: place }, '');
        }
        const place = { id, key: explicit || !history.state?.readerPlace?.key ? performance.timeOrigin + performance.now() : history.state.readerPlace.key };
        positions.delete(place.key);
        const next = { ...history.state, readerPlace: place };
        delete next.searchReturn;
        history[explicit ? 'pushState' : 'replaceState'](next, '', url);
    }

    window.addEventListener('scroll', () => {
        if (state.feed && !state.feedFrame) {
            state.feedFrame = requestAnimationFrame(() => {
                state.feedFrame = 0;
                trackFeedPosition();
            });
        }
        const key = history.state?.readerPlace?.key;
        if (state.active && key && !state.controls.parentNode.classList.contains('reader-pulling')) positions.set(key, scrollY);
    }, { passive: true });

    function restoreLocation() {
        if (!state.active) return;
        const place = history.state?.readerPlace;
        const id = place?.id || decodeURIComponent(location.hash.slice(1)) || state.topics[0].id;
        const y = positions.get(place?.key) ?? place?.y;
        goToId(id, { animate: false, scroll: !Number.isFinite(y), updateHash: false });
        if (Number.isFinite(y)) window.scrollTo({ top: y, behavior: 'instant' });
    }

    function getReaderScrollTop(index = state.index) {
        if (state.feed) {
            const sticky = Number.parseFloat(getComputedStyle(state.controls).top) || 0;
            return Math.max(0, window.scrollY + state.topics[index].getBoundingClientRect().top - state.controls.offsetHeight - sticky - 4);
        }
        if (!state.anchor || !state.toolbar) return window.scrollY;
        const anchorTop = state.anchor.getBoundingClientRect().top + window.scrollY;
        const stickyOffset = Number.parseFloat(window.getComputedStyle(state.controls || state.toolbar).top) || 0;
        return Math.max(0, Math.round(anchorTop - stickyOffset));
    }

    function scrollToReader(targetTop) {
        const y = Number.isFinite(targetTop) ? targetTop : getReaderScrollTop();
        window.scrollTo({ top: y, behavior: 'auto' });
    }

    function onPointerDown(event) {
        if (!state.active || state.swipe || !event.isPrimary || event.button !== 0) return;
        // Перелистывание жестом предназначено только для сенсорных экранов.
        // Перетаскивание мышью на компьютере должно оставаться обычным
        // выделением текста для копирования.
        if (event.pointerType !== 'touch') return;
        if (!event.target.closest || event.target.closest(SWIPE_BLOCK_SELECTOR)) return;
        if (document.querySelector('.settings-modal:not(.hidden), .auth-overlay:not(.hidden), .lightbox-overlay.open')) return;

        state.swipe = {
            pointerId: event.pointerId,
            pointerType: event.pointerType,
            startX: event.clientX,
            startY: event.clientY,
            deltaX: 0,
            deltaY: 0,
            horizontal: false,
            cancelled: false
        };
    }

    function onPointerMove(event) {
        if (!state.swipe || state.swipe.cancelled || event.pointerId !== state.swipe.pointerId) return;
        if (window.getSelection()?.toString().trim()) { cancelSwipe(); return; }
        const deltaX = event.clientX - state.swipe.startX;
        const deltaY = event.clientY - state.swipe.startY;
        state.swipe.deltaX = deltaX;
        state.swipe.deltaY = deltaY;

        if (!state.swipe.horizontal) {
            if (Math.abs(deltaX) < 10 && Math.abs(deltaY) < 10) return;
            if (Math.abs(deltaY) >= Math.abs(deltaX)) {
                state.swipe.cancelled = true;
                return;
            }
            state.swipe.horizontal = true;
            document.body.classList.add('exp-reader-pointer-active');
            event.currentTarget.setPointerCapture?.(event.pointerId);
        }

        event.preventDefault();
        const current = state.topics[state.index];
        const againstEdge = (state.index === 0 && deltaX > 0)
            || (state.index === state.topics.length - 1 && deltaX < 0);
        const distance = Math.max(-12, Math.min(12, deltaX * (againstEdge ? 0.035 : 0.075)));
        const opacity = Math.max(0.94, 1 - Math.abs(deltaX) / 1400);
        current.classList.add('exp-reader-dragging');
        current.style.setProperty('--exp-reader-drag-x', `${distance}px`);
        current.style.setProperty('--exp-reader-drag-opacity', String(opacity));
    }

    function onPointerEnd(event) {
        if (!state.swipe || event.pointerId !== state.swipe.pointerId) return;
        const swipe = state.swipe;
        const current = state.topics[state.index];
        current.classList.remove('exp-reader-dragging');
        current.style.removeProperty('--exp-reader-drag-x');
        current.style.removeProperty('--exp-reader-drag-opacity');
        state.swipe = null;
        document.body.classList.remove('exp-reader-pointer-active');

        if (!swipe.horizontal || swipe.cancelled) return;
        const isLongEnough = Math.abs(swipe.deltaX) >= 56;
        const isHorizontal = Math.abs(swipe.deltaX) > Math.abs(swipe.deltaY) * 1.25;
        if (!isLongEnough || !isHorizontal) return;

        const delta = swipe.deltaX < 0 ? 1 : -1;
        goToIndex(adjacentIndex(delta), { source: 'swipe' });
    }

    function cancelSwipe() {
        const current = state.topics[state.index];
        if (current) {
            current.classList.remove('exp-reader-dragging');
            current.style.removeProperty('--exp-reader-drag-x');
            current.style.removeProperty('--exp-reader-drag-opacity');
        }
        state.swipe = null;
        document.body.classList.remove('exp-reader-pointer-active');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initExperimentalReader);
    } else {
        initExperimentalReader();
    }
})();
