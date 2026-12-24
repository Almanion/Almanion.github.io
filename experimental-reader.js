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
    const ICON_LEFT = arrowIcon('M15 5l-7 7 7 7');
    const ICON_RIGHT = arrowIcon('M9 5l7 7-7 7');
    const SWIPE_BLOCK_SELECTOR = 'a, button, input, textarea, select, option, label, [contenteditable="true"], img, figure, table, pre, code, .katex-display, .chem-table-wrap, .table-wrapper, [data-no-reader-swipe]';

    function initExperimentalReader() {
        const main = document.querySelector('.main-content');
        if (!main || document.body.classList.contains('matcenter-page')) return;

        state.topics = Array.from(main.querySelectorAll('.content-section > .topic[id]'));
        const subject = prepareContents(main);
        if (!state.topics.length) return;

        state.sections = Array.from(new Set(state.topics.map(topic => topic.closest('.content-section'))));
        const menuNumbers = getMenuNumbers();
        document.querySelectorAll('.nav-link[href^="#"]').forEach(link => {
            const id = decodeURIComponent(link.getAttribute('href').slice(1));
            if (!id) return;
            state.sidebarLinks.set(id, link);
            const topic = document.getElementById(id);
            if (!topic?.matches('.topic')) return;
            const number = menuNumbers.get(topic);
            if (number && !/^(?:§\s*)?\d+(?:\.|\s)/.test(link.textContent.trim())) link.dataset.readerNumber = number;
            const first = topic.querySelector('.topic-title')?.firstChild;
            if (number && first?.nodeType === Node.TEXT_NODE && first.data.startsWith(number + ' ')) {
                const index = document.createElement('span');
                index.className = 'reader-topic-number';
                index.textContent = number;
                first.deleteData(0, number.length);
                first.before(index);
            }
        });
        buildReaderUi(main, subject);
        if (location.pathname.split('/').pop() === 'likbez.html') buildCourseSwitcher();
        const titleButton = state.toolbar.querySelector('.exp-reader-topic');
        titleButton.addEventListener('click', () => {
            if (window.innerWidth <= 768) {
                openMobileMenu(titleButton);
                revealCurrentNav(document.getElementById('sidebar'), true);
            } else {
                expandSidebar(titleButton);
            }
        });
        bindReaderEvents(main);

        window.experimentalReader = {
            isActive: () => state.active,
            goToId,
            revealElement
        };

        syncExperimentalReader();
    }

    function getMenuNumbers() {
        const numbers = new Map();
        state.sections.forEach((section, index) => {
            const topics = Array.from(section.querySelectorAll(':scope > .topic[id]'));
            const titles = topics.map(getTopicTitle);
            // Only generate positions for a wholly unnumbered series. Leave
            // appendices, § labels and standalone activities as written.
            const automatic = topics.length > 1 && !titles.some(title => /^(?:§|\d+(?:\.|\s))/.test(title));
            const prefix = state.sections.length > 1 ? (index + 1) + '.' : '';
            topics.forEach((topic, i) => {
                const number = automatic ? prefix + (i + 1) : titles[i].match(/^\d+(?:\.\d+)*\.?(?=\s)/)?.[0];
                if (number) numbers.set(topic, number);
            });
        });
        return numbers;
    }

    function prepareContents(main) {
        const sidebar = document.getElementById('sidebar');
        const title = normalizeText(main.querySelector('.page-header h1')?.textContent);
        if (!sidebar) return title;
        document.body.classList.add('reader-page');
        const english = document.documentElement.lang === 'en';
        const heading = sidebar.querySelector('.nav-section:not(.other-subjects) > h3');
        const section = normalizeText(heading?.textContent);
        const subject = title && section.startsWith(title) ? section : title;
        if (heading && section === subject) heading.textContent = english ? 'Contents' : 'Содержание';
        // Older notes include an external course link in the original subtitle.
        const subtitle = main.querySelector('.page-header .subtitle');
        if (state.topics.length && subtitle?.querySelector('a')) {
            const meta = subtitle.cloneNode(true);
            meta.className = 'reader-source';
            sidebar.querySelector('.nav-menu')?.append(meta);
            subtitle.querySelectorAll('a').forEach(link => { link.tabIndex = -1; });
        }
        const search = sidebar.querySelector('#searchInput');
        if (search) {
            const narrow = matchMedia('(max-width: 359px)');
            function labelSearch() {
                search.placeholder = narrow.matches
                    ? (english ? 'Search' : 'Поиск')
                    : (english ? 'Search this subject' : 'Поиск по предмету');
            }
            labelSearch();
            narrow.addEventListener('change', labelSearch);
            const hint = document.createElement('kbd');
            hint.textContent = /Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
            hint.setAttribute('aria-hidden', 'true');
            search.after(hint);
        }
        return subject;
    }

    function buildReaderUi(main, subject) {
        const anchor = document.createElement('span');
        anchor.className = 'exp-reader-anchor';
        anchor.setAttribute('aria-hidden', 'true');

        const toolbar = document.createElement('nav');
        toolbar.className = 'exp-reader-toolbar';
        toolbar.hidden = true;
        toolbar.setAttribute('aria-label', 'Навигация по разделам конспекта');
        toolbar.innerHTML = `
            <div class="exp-reader-status" aria-live="polite">
                <button type="button" class="exp-reader-topic" aria-controls="sidebar" aria-expanded="false">
                    <span class="reader-subject"></span>
                    <span class="reader-short-topic"></span>
                    ${ICON_RIGHT}<span class="reader-context"></span>
                </button>
                <span class="exp-reader-part" id="readerCurrentPart"></span>
                <div class="exp-reader-progress" role="progressbar" aria-describedby="readerCurrentPart" aria-label="Прогресс по подразделам текущего раздела" aria-valuemin="1">
                    <span></span>
                </div>
            </div>
            <button class="exp-reader-arrow" type="button" data-reader-action="prev" aria-label="Предыдущий раздел">
                ${ICON_LEFT}
            </button>
            <span class="exp-reader-count"><b></b> / <span></span></span>
            <button class="exp-reader-arrow" type="button" data-reader-action="next" aria-label="Следующий раздел">
                ${ICON_RIGHT}
            </button>`;
        toolbar.querySelector('.reader-subject').textContent = subject;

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
        state.controls.after(label);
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
        window.addEventListener('almanion-block-style-changed', () => {
            if (document.body.hasAttribute('data-quiet-blocks')) {
                // Hydrate only groups whose members already have individual copy controls.
                main.querySelectorAll('.topic:has(.formula-group .copy-block-btn)').forEach(addCopyButtons);
            } else {
                main.querySelectorAll('.formula-group[data-copy-ready]').forEach(group => {
                    group.querySelector(':scope > .copy-block-btn')?.remove();
                    group.classList.remove('copyable-block');
                    delete group.dataset.copyReady;
                });
            }
        });
        if ('ResizeObserver' in window) {
            new ResizeObserver(() => {
                updateFragmentInset();
                watchTopicHeading();
            }).observe(state.controls);
        }
        window.addEventListener('resize', updateFragmentInset, { passive: true });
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
        preview.setAttribute('aria-hidden', 'true');
        preview.dataset.printExclude = 'true';
        const title = document.createElement('strong');
        preview.append(title);
        state.footer.after(preview);

        let topic = null;
        let origin = 0, travel = 0;
        let progress = 0, target = 0, response = 0;
        let frame = 0, lastTime = 0;
        let returning = false;

        function hide() {
            if (!topic) return;
            cancelAnimationFrame(frame);
            if (topic === state.topics[state.index]) window.scrollTo({ top: origin, behavior: 'instant' });
            preview.hidden = true;
            preview.removeAttribute('style');
            main.classList.remove('reader-pulling', 'reader-pull-motion');
            topic = null;
            frame = lastTime = progress = target = 0;
            returning = false;
        }

        function open() {
            const page = document.scrollingElement;
            origin = Math.max(0, Math.min(page.scrollTop, page.scrollHeight - page.clientHeight));
            topic = state.topics[state.index];
            title.textContent = getTopicTitle(state.topics[adjacentIndex(1)]);
            preview.hidden = false;
            main.classList.add('reader-pulling');
            main.classList.toggle('reader-pull-motion', gestureMotion());
            const inset = parseFloat(getComputedStyle(main).paddingBottom) || 0;
            const space = Math.max(0, page.clientHeight - inset - preview.getBoundingClientRect().top);
            travel = Math.max(96, title.offsetHeight + 18);
            // Reserve the entire reveal once. The gesture then moves only the viewport and title.
            preview.style.setProperty('--pull-space', space + 'px');
            preview.style.height = space + travel + 'px';
        }

        function paint(now) {
            frame = 0;
            const dt = lastTime ? now - lastTime : 16;
            lastTime = now;
            progress += (target - progress) * (response ? 1 - Math.exp(-dt / response) : 1);
            if (Math.abs(target - progress) < .001) progress = target;
            const distance = travel * progress * (1.7 - .7 * progress);
            preview.style.setProperty('--pull-progress', progress);
            window.scrollTo({ top: origin + distance, behavior: 'instant' });
            if (progress !== target) frame = requestAnimationFrame(paint);
            else if (returning) hide();
            else lastTime = 0;
        }

        function draw(value, wheel) {
            if (!topic) open();
            returning = false;
            target = value;
            response = wheel && main.classList.contains('reader-pull-motion') ? 45 : 0;
            if (!frame) frame = requestAnimationFrame(paint);
        }

        function release() {
            if (!topic || returning) return;
            returning = true;
            target = 0;
            response = main.classList.contains('reader-pull-motion') ? 38 : 0;
            if (!frame) frame = requestAnimationFrame(paint);
        }

        return { draw, release, hide, get active() { return !!topic; }, get progress() { return progress; } };
    }

    let gestureTransition = null;
    function gestureMotion() {
        return document.documentElement.dataset.pageMotion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function cancelGestureTransition() {
        if (!gestureTransition) return;
        gestureTransition.skipTransition();
        gestureTransition = null;
        delete document.documentElement.dataset.readerTurn;
    }

    function turnByGesture(delta, source) {
        const next = adjacentIndex(delta);
        if (next < 0 || gestureTransition) return false;
        const previous = state.index;
        const change = () => goToIndex(next, { source, animate: false, gestureTransition });
        if (!gestureMotion()) return change();
        if (!document.startViewTransition) {
            change();
            state.topics[next].animate([{ opacity: .65 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
            return true;
        }
        // Keep the last dragged frame visible while the next paragraph and its math are laid out.
        document.documentElement.dataset.readerTurn = source;
        const transition = document.startViewTransition(() => {
            if (gestureTransition === transition && state.index === previous && adjacentIndex(delta) === next) change();
        });
        gestureTransition = transition;
        transition.ready.catch(() => {});
        transition.finished.finally(() => {
            if (gestureTransition === transition) {
                gestureTransition = null;
                delete document.documentElement.dataset.readerTurn;
            }
        });
        return true;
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
        let tailTimer;

        function releaseWheelTail() {
            window.removeEventListener('wheel', consumeWheelTail, true);
            window.clearTimeout(tailTimer);
            if (wheelMode === 'turned') wheelMode = 'scroll';
        }

        function consumeWheelTail(event) {
            const now = performance.now();
            if (now - lastWheel > wheelPause || event.deltaY <= 0 || Math.abs(event.deltaX) > event.deltaY
                || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
                releaseWheelTail();
                return;
            }
            if (event.cancelable) event.preventDefault();
            lastWheel = now;
            window.clearTimeout(tailTimer);
            tailTimer = window.setTimeout(releaseWheelTail, wheelPause);
        }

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
            if (!canPull()) { reset(); return false; }
            return turnByGesture(1, 'pull');
        }

        function reset(event) {
            touch = null;
            wheelDistance = 0;
            if (event?.type !== 'almanion:topic-visible' || wheelMode !== 'turned') {
                releaseWheelTail();
                wheelMode = 'scroll';
            }
            window.clearTimeout(wheelTimer);
            preview.hide();
        }
        state.cancelPull = () => { cancelGestureTransition(); reset(); };
        window.addEventListener('almanion:topic-visible', reset);
        window.addEventListener('pagehide', state.cancelPull);
        window.addEventListener('orientationchange', state.cancelPull);

        main.addEventListener('touchstart', event => {
            main.removeEventListener('touchmove', onTouchMove);
            consumeTouch = false;
            touch = null;
            if (gestureTransition) return;
            if (event.touches.length !== 1 || (!preview.active && !atBottom()) || !canPull() || !eligibleTarget(event.target)) {
                preview.release(); return;
            }
            window.clearTimeout(wheelTimer);
            wheelDistance = 0;
            wheelMode = 'scroll';
            const finger = event.touches[0];
            const base = preview.progress * threshold;
            if (preview.active) preview.draw(preview.progress, false);
            touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY, base, pulling: false };
            main.addEventListener('touchmove', onTouchMove, { passive: false });
        }, { passive: true });

        function onTouchMove(event) {
            if (consumeTouch && event.touches.length === 1) {
                if (event.cancelable) event.preventDefault();
                return;
            }
            if (!touch) return;
            const finger = event.touches[0];
            if (event.touches.length !== 1 || finger.identifier !== touch.id || !event.cancelable) {
                touch = null; preview.release(); return;
            }
            const up = touch.y - finger.clientY;
            const across = Math.abs(touch.x - finger.clientX);
            if (!touch.pulling) {
                if (up < -8 || (across > 12 && across * 1.5 > up)) { touch = null; preview.release(); return; }
                if (up < 8) return;
                // Even a single coalesced move must reveal the title before it can turn the page.
                touch.offset = Math.max(0, up - threshold * 0.8);
            }
            event.preventDefault();
            touch.pulling = true;
            consumeTouch = move(Math.max(0, touch.base + up - touch.offset));
        }

        function finishTouch(event) {
            main.removeEventListener('touchmove', onTouchMove);
            if ((consumeTouch || touch?.pulling) && event.cancelable) event.preventDefault();
            if (!consumeTouch && event.type === 'touchend' && touch?.pulling && !event.touches.length) {
                const finger = event.changedTouches[0];
                const up = touch.y - finger.clientY;
                const reached = touch.base + up - touch.offset >= threshold && up > Math.abs(touch.x - finger.clientX) * 1.5;
                if (finger.identifier === touch.id && reached) consumeTouch = move(threshold);
            }
            if (!consumeTouch) preview.release();
            touch = null;
            consumeTouch = false;
        }
        main.addEventListener('touchend', finishTouch, { passive: false });
        main.addEventListener('touchcancel', finishTouch, { passive: false });

        main.addEventListener('wheel', event => {
            const now = performance.now();
            if (now - lastWheel > wheelPause) wheelMode = wheelDistance || preview.active || atBottom() ? 'pull' : 'scroll';
            lastWheel = now;
            const modified = event.ctrlKey || event.shiftKey || event.altKey || event.metaKey;
            if (modified || event.deltaY <= 0 || Math.abs(event.deltaX) > event.deltaY || !event.cancelable) {
                wheelMode = 'scroll';
                if (wheelDistance) reset();
                return;
            }
            // Momentum from reaching the bottom or turning a page is still the original scroll.
            if (wheelMode === 'turned' || gestureTransition) {
                event.preventDefault();
                return;
            }
            if (wheelMode !== 'pull' || touch) return;
            if (!wheelDistance && ((!preview.active && !atBottom()) || !canPull() || !eligibleTarget(event.target))) {
                wheelMode = 'scroll';
                return;
            }
            event.preventDefault();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
            if (!wheelDistance) wheelDistance = preview.progress * threshold;
            wheelDistance += Math.min(event.deltaY * unit, 50);
            window.clearTimeout(wheelTimer);
            if (move(wheelDistance, true)) {
                wheelMode = 'turned';
                lastWheel = performance.now();
                // A snapshot or the shorter new page can retarget the remaining wheel events to <html>.
                window.addEventListener('wheel', consumeWheelTail, { capture: true, passive: false });
                tailTimer = window.setTimeout(releaseWheelTail, wheelPause);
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
    function anchorLayoutChange(topic, previousTop) {
        const linked = previousTop === undefined;
        const controller = new AbortController();
        const observer = window.ResizeObserver && new ResizeObserver(align);
        let stableTimer;
        let afterCloseFrame;
        function release() {
            cancelAnimationFrame(afterCloseFrame);
            observer?.disconnect();
            controller.abort();
            clearTimeout(stableTimer);
            state.releaseLayoutAnchor = null;
        }
        function align() {
            if (!topic.getClientRects().length) return;
            const delta = topic.getBoundingClientRect().top - (previousTop ?? fragmentInset());
            if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
            clearTimeout(stableTimer);
            if (!linked && !document.querySelector('#settingsModal[aria-hidden="false"]')) stableTimer = setTimeout(release, 500);
        }
        state.releaseLayoutAnchor = release;
        for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
            window.addEventListener(type, event => {
                if (!event.target.closest?.('#settingsModal')) release();
            }, { capture: true, passive: true, signal: controller.signal });
        }
        if (linked) {
            // A native fragment jump and the saved note scale can both arrive late.
            // Follow the requested heading until the reader first interacts.
            window.addEventListener('scroll', align, { passive: true, signal: controller.signal });
            window.addEventListener('almanion-settings-ready', align, { once: true, signal: controller.signal });
        } else {
            // WebKit restores the viewport after the sheet relinquishes focus.
            window.addEventListener('almanion-settings-closed', () => {
                afterCloseFrame = requestAnimationFrame(align);
            }, { once: true, signal: controller.signal });
        }
        observer?.observe(topic.closest('main') || topic.parentElement);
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
        state.footer.hidden = state.topics.length < 2;
        document.body.classList.add('exp-reader-active');
        document.body.classList.toggle('exp-reader-feed', state.feed);

        const hashId = decodeURIComponent(window.location.hash.slice(1));
        const hashTarget = document.getElementById(hashId);
        const hashIndex = state.topics.indexOf(hashTarget?.closest('.topic'));
        state.index = hashIndex >= 0 ? hashIndex : 0;
        applyTopicVisibility();
        prepareTopic(state.topics[state.index]);
        updateReaderUi();
        updateFragmentInset();

        if (history.state?.readerPlace) restoreLocation();
        else if (hashIndex >= 0) {
            goToId(hashId, { animate: false, updateHash: false });
            if (state.feed && !new URLSearchParams(location.search).has('find')) anchorLayoutChange(hashTarget);
        }
    }

    function goToId(id, options) {
        const target = document.getElementById(id);
        const index = state.topics.indexOf(target?.closest('.topic'));
        if (index < 0) return false;
        const settings = { scroll: true, updateHash: true, ...(options || {}) };
        const nested = target !== state.topics[index];
        if (!goToIndex(index, { ...settings, targetId: id, scroll: !nested && settings.scroll })) return false;
        if (nested && settings.scroll) {
            const offset = fragmentInset();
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
        if (gestureTransition && options?.gestureTransition !== gestureTransition) cancelGestureTransition();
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
        state.toolbar.querySelector('.exp-reader-count b').textContent = currentNumber;
        state.toolbar.querySelector('.exp-reader-count span').textContent = total;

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
        const context = entry.querySelector('.reader-context');
        const section = getPartTitle(current).replace(/^\d+\.\s+/, '');
        current.dataset.readerSection = section;
        // Keep the number and the first clause. The button's accessible name
        // and the desktop breadcrumb still have the complete heading.
        entry.querySelector('.reader-short-topic').textContent = topic.replace(/([а-яёa-z)]{2})[.:]\s+.*$/i, '$1');
        context.textContent = topic;
        entry.title = [document.documentElement.lang === 'en' ? 'Open contents' : 'Открыть оглавление',
            entry.querySelector('.reader-subject').textContent, section !== topic && section, topic].filter(Boolean).join(' · ');
        entry.setAttribute('aria-label', entry.title);
        const heading = current.querySelector('.topic-title');
        if (!heading || !('IntersectionObserver' in window)) {
            entry.classList.remove('is-past-heading');
            return;
        }
        const inset = Math.ceil(state.controls.getBoundingClientRect().height + (parseFloat(getComputedStyle(state.controls).top) || 0));
        entry.classList.toggle('is-past-heading', heading.getBoundingClientRect().bottom <= inset);
        state.headingObserver = new IntersectionObserver(([record], observer) => {
            if (observer === state.headingObserver) {
                context.textContent = record.isIntersecting ? section : topic;
                entry.classList.toggle('is-past-heading', !record.isIntersecting && record.boundingClientRect.bottom <= inset + 1);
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
        // Measure wrapped rows once the navigation fonts and fixed tools are in place.
        if (nextLink && window.innerWidth > 1050 && typeof revealCurrentNav === 'function') {
            document.fonts.ready.then(() => {
                if (state.activeSidebarLink === nextLink) revealCurrentNav(nextLink.closest('.sidebar'));
            });
        }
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

    function fragmentInset() {
        const stickyTop = Number.parseFloat(getComputedStyle(state.controls).top) || 0;
        return Math.ceil(stickyTop + state.controls.getBoundingClientRect().height) + 8;
    }

    function updateFragmentInset() {
        state.controls.parentElement.style.setProperty('--reader-fragment-inset', fragmentInset() + 'px');
    }

    function getReaderScrollTop(index = state.index) {
        if (state.feed) {
            return Math.max(0, window.scrollY + state.topics[index].getBoundingClientRect().top - fragmentInset());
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
        if (!event.isPrimary) { cancelSwipe(); return; }
        if (!state.active || state.swipe || gestureTransition || event.button !== 0) return;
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
            cancelled: false,
            frame: 0,
            topic: state.topics[state.index]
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
        const swipe = state.swipe;
        if (swipe.frame) return;
        swipe.frame = requestAnimationFrame(() => {
            swipe.frame = 0;
            const dx = swipe.deltaX;
            const limit = adjacentIndex(dx < 0 ? 1 : -1) < 0 ? 12 : 32;
            swipe.distance = limit * Math.tanh(dx / 150);
            swipe.topic.classList.add('exp-reader-dragging');
            swipe.topic.style.setProperty('--exp-reader-drag-x', swipe.distance + 'px');
        });
    }

    function onPointerEnd(event) {
        if (!state.swipe || event.pointerId !== state.swipe.pointerId) return;
        const swipe = state.swipe;
        cancelSwipe();

        if (!swipe.horizontal || swipe.cancelled) return;
        const isLongEnough = Math.abs(swipe.deltaX) >= 56;
        const isHorizontal = Math.abs(swipe.deltaX) > Math.abs(swipe.deltaY) * 1.25;
        if (!isLongEnough || !isHorizontal) return;

        const delta = swipe.deltaX < 0 ? 1 : -1;
        turnByGesture(delta, 'swipe');
    }

    function cancelSwipe() {
        const swipe = state.swipe;
        if (swipe) {
            cancelAnimationFrame(swipe.frame);
            swipe.topic.classList.remove('exp-reader-dragging');
            swipe.topic.style.removeProperty('--exp-reader-drag-x');
            if (swipe.distance && gestureMotion()) {
                swipe.topic.animate([{ translate: swipe.distance + 'px 0' }, { translate: '0 0' }],
                    { duration: 150, easing: 'ease-out' });
            }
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
