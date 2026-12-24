(function () {
    'use strict';
    const M = window.PhysicsForecast;
    const $ = id => document.getElementById(id);
    const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
    const percentFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
    const stampFmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
    const amount = cents => fmt.format(cents / 100);
    const points = cents => amount(cents) + ' оч.';
    const shareForms = { one: 'доля', few: 'доли', many: 'долей' };
    const plurals = new Intl.PluralRules('ru');
    function shares(qty, accusative = false) {
        const form = plurals.select(qty);
        return qty + ' ' + (accusative && form === 'one' ? 'долю' : shareForms[form]);
    }
    // Keep an amount and its unit on the same line in the phone ticket and receipt.
    const withUnits = text => text.replace(/(\d) (?=оч\.|дол)/gu, '$1\u00a0');
    const priceInput = cents => (cents / 100).toFixed(2).replace('.', ',');
    function readPoints(value) {
        const match = /^(\d*)(?:[.,](\d{1,2}))?$/.exec(value.trim());
        if (!match || (!match[1] && !match[2])) return NaN;
        const cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
        return Number.isSafeInteger(cents) ? cents : NaN;
    }
    const ledger = window.ForecastLedger;
    const { date, phaseLabel } = ledger;
    let outcomesVersion = '', walletVersion = '', bookVersion = '', tapeVersion = '';
    let engine = M.create(), readLedger = ledger.createReader(), selectedId = null, user = null, connected = false, offset = 0, ready = false, busy = false;
    let epoch = 0, clock = 0, connectionTimer, feedOff, pendingSnapshot, historyLimit = 12, ticket = null;
    const review = $('tradeReview'), sheet = $('tradeSheet'), tradeForm = $('tradeForm'), tradeTicket = $('tradeTicket');
    let reviewedOrder = null, receivedOrder = '', receiptCheck = null, sheetOrigin = null;
    let orderLimit = 12;
    const initialTapeLimit = 3, overviewTapeLimit = 12;
    let tapeLimit = initialTapeLimit;
    let pendingDestination = true, shareTimer, shareOrigin;
    let firstPaint = true, renderedToday = '', nextClose = Infinity;
    let buyQuantity = '5', choseOutcome = false;
    const api = window.AlmanionAccount;
    const now = () => Date.now() + offset;
    const chart = window.createPhysicsForecastChart(now);
    const guide = window.createForecastGuide(() => {
        if (!sheet.open) return;
        const trigger = sheetOrigin.trigger, day = selectedId, scroll = sheet.scrollTop;
        closeTradeSheet(false);
        return () => {
            if (!ready || day !== selectedId || !phone.matches || M.status(market(), now()) !== 'open') return;
            openTradeSheet(trigger);
            sheet.scrollTop = scroll;
        };
    });
    const ranking = window.createForecastRanking(api, amount);
    const tradeDrafts = window.createForecastTradeDrafts({ now, readPoints,
        points: value => withUnits(points(value)), shares: value => withUnits(shares(value)) });
    const feed = window.createForecastFeed({ node, shares, percentFmt, now, navigate: openFromFeed, hasDraft: tradeDrafts.has });
    const eventPicker = $('eventPicker'), eventDialog = $('forecastEvents'), eventList = $('forecastEventList');
    const pickerSearch = $('pickerSearch'), pickerClear = $('pickerClear');
    let eventListVersion = '';
    const execution = tradeForm.elements.execution;
    const market = () => engine.markets.get(selectedId);
    const jumpBar = $('forecastJumps'), jumpLinks = [...jumpBar.querySelectorAll('a[href^="#"]')];
    const wallet = $('portfolio'), walletToggle = $('walletToggle');
    const desk = window.createForecastDesk({ node, points, amount, shares, now,
        session: () => ({ state: engine, uid: user?.uid, connected, busy }),
        visit: ({ jump, order, sell }) => visitWalletEvent(jump, sell, order) });
    const walletJump = jumpBar.querySelector('a[href="#portfolio"]');
    const sectionJumps = jumpLinks.filter(link => link !== walletJump);
    const phone = matchMedia('(max-width: 759px), (orientation: landscape) and (max-width: 1024px) and (max-height: 540px) and (pointer: coarse)');
    const book = $('publicOrders'), moreBookLevels = $('moreBookLevels');
    const bookJump = jumpBar.querySelector('a[href="#publicOrders"]');
    let jumpFrame = 0;
    function updateJumps() {
        if (jumpBar.hidden || jumpFrame) return;
        jumpFrame = requestAnimationFrame(() => {
            jumpFrame = 0;
            if (jumpBar.hidden || overview.open || $('chartDialog').open || sheet.open) return;
            let active = walletJump;
            if (!wallet.open || !phone.matches) {
                const edge = wallet.getBoundingClientRect().height + (phone.matches ? 0 : jumpBar.offsetHeight) + Math.min(60, innerHeight * .15);
                const visible = sectionJumps.filter(link => !link.hidden);
                active = visible[0];
                for (const link of visible) {
                    if ($(link.hash.slice(1)).getBoundingClientRect().top <= edge) active = link;
                }
                const bottom = document.scrollingElement.scrollHeight - scrollY - innerHeight;
                if (bottom <= 2 && scrollY > 0) {
                    const destination = visible.find(link => link.hash === location.hash);
                    const target = destination && $(destination.hash.slice(1)).getBoundingClientRect();
                    active = target && target.bottom >= edge && target.top < innerHeight ? destination : visible.at(-1);
                }
            }
            for (const link of jumpLinks) {
                if (link === active) link.setAttribute('aria-current', 'location');
                else link.removeAttribute('aria-current');
            }
        });
    }
    function updateWalletSize() {
        document.body.style.setProperty('--forecast-wallet-height', Math.ceil(wallet.getBoundingClientRect().height) + 'px');
        updateJumps();
    }
    function applyWalletHash() {
        if (!wallet.hidden) wallet.open = location.hash === '#portfolio';
        updateJumps();
    }
    function updateTradeViewport() {
        if (!sheet.open || !window.visualViewport) return;
        const input = document.activeElement;
        const typing = input?.matches('#budget, #quantity, #limitPrice');
        const { height, offsetTop } = window.visualViewport;
        sheet.style.setProperty('--trade-viewport-height', height + 'px');
        sheet.style.setProperty('--trade-viewport-top', offsetTop + 'px');
        sheet.toggleAttribute('data-keyboard', Boolean(typing && innerHeight - height > 100));
        if (typing) {
            const bounds = input.getBoundingClientRect();
            if (bounds.bottom > offsetTop + height - 12) {
                sheet.scrollBy({ top: bounds.top + bounds.height / 2 - offsetTop - height / 2, behavior: 'instant' });
            }
        }
    }
    phone.addEventListener('change', updateJumps);
    window.addEventListener('scroll', updateJumps, { passive: true });
    window.addEventListener('resize', updateWalletSize);
    window.addEventListener('hashchange', applyWalletHash);
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(updateWalletSize).observe(wallet);
        // The order column can be taller than the viewport. Let the reader
        // reach its last row before pinning it next to the market history.
        const orders = $('personalActivity');
        new ResizeObserver(([entry]) => {
            orders.style.setProperty('--orders-height', Math.ceil(entry.contentRect.height) + 'px');
        }).observe(orders);
        new ResizeObserver(updateJumps).observe(jumpBar.parentElement);
    }
    wallet.addEventListener('toggle', updateJumps);
    document.addEventListener('click', event => {
        const target = event.target;
        const jump = target.closest('#forecastJumps a[href^="#"], .forecast-portfolio-jumps a, #ticketChart');
        const ordinaryClick = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
        if (target.closest('a[href="#portfolio"]') && !wallet.hidden && ordinaryClick) {
            event.preventDefault();
            if (location.hash !== '#portfolio') history.replaceState(history.state, '', '#portfolio');
            wallet.open = true;
            walletToggle.focus({ preventScroll: true });
        } else if (ordinaryClick && jump?.id === 'walletOrdersLink' && jump.dataset.global === 'true') {
            event.preventDefault();
            desk.open('orders');
        } else if (ordinaryClick && jump && !jumpBar.hidden) {
            const destination = $(jump.hash.slice(1));
            if (jump.hidden || !destination || destination.closest('[hidden]')) return;
            event.preventDefault();
            if (jump.id === 'ticketChart') {
                if (busy) return;
                closeTradeSheet(false);
            }
            wallet.open = false;
            // Moving around the same market should take a single Back to undo.
            if (location.hash !== jump.hash) history.replaceState(history.state, '', jump.hash);
            if (!event.detail || jump.id === 'ticketChart') destination.focus({ preventScroll: true });
            scrollToSection(destination);
            updateJumps();
        } else if (wallet.open && (!wallet.contains(target) || target.closest('.forecast-portfolio-jumps a'))) {
            wallet.open = false;
        }
    });
    // Move the existing live panels together. This keeps the graph cursor, filters,
    // order book and trade form independent, with only one set of subscriptions.
    const overview = $('marketOverview'), overviewScroll = $('overviewScroll');
    const overviewButtons = [...overview.querySelectorAll('.overview-switch button')];
    const wideOverview = matchMedia('(min-width: 960px) and (min-height: 560px)');
    const overviewPanels = overviewButtons.map(button => ({
        button, panel: $(button.getAttribute('aria-controls')), slot: document.createElement('div')
    }));
    let overviewOrigin, lastPanel = 'marketChart';
    const panelScroll = new Map();
    function showPanel(id) {
        const wide = wideOverview.matches;
        if (id === book.id && book.hidden) id = 'marketTape';
        lastPanel = id;
        const selected = wide && id === 'marketChart' ? 'marketTape' : id;
        overview.toggleAttribute('data-wide', wide);
        for (const { button, panel } of overviewPanels) {
            button.hidden = (wide && panel.id === 'marketChart') || (panel === book && book.hidden);
            button.setAttribute('aria-pressed', String(panel.id === selected));
            panel.toggleAttribute('data-inactive', panel.id !== selected && !(wide && panel.id === 'marketChart'));
        }
        if (!wide) overviewScroll.scrollTop = panelScroll.get(selected) || 0;
    }
    function updateOverview(m) {
        $('overviewQuestion').textContent = m.question;
        $('overviewCount').textContent = $('tapeCount').textContent;
        $('overviewStats').textContent = [$('roundState').textContent,
            $('marketDeadline').hidden ? '' : $('marketDeadline').textContent, $('activityNumbers').textContent].filter(Boolean).join(' · ');
        if (book.hidden && !overviewButtons[2].hidden) {
            const moveFocus = book.contains(document.activeElement) || document.activeElement === overviewButtons[2];
            showPanel(lastPanel);
            if (moveFocus) overviewButtons[1].focus({ preventScroll: true });
        }
    }
    function closeOverview(restore = true) {
        if (!overviewOrigin) return;
        if ($('chartDialog').open) $('chartExpand').click();
        if (!wideOverview.matches) panelScroll.set(lastPanel, overviewScroll.scrollTop);
        if (overview.open) overview.close();
        for (const { panel, slot } of overviewPanels) {
            panel.removeAttribute('data-inactive');
            slot.replaceWith(panel);
        }
        const { top, trigger, side, compactLimit, row, count } = overviewOrigin;
        overviewOrigin = null;
        if (restore) {
            tapeLimit = side === tapeSide.value ? compactLimit : initialTapeLimit;
            renderMarketTape(market());
            const sameList = count === market().trades.length && side === tapeSide.value;
            const button = sameList && $('marketTapeList').children[row]?.querySelector('button');
            (trigger.isConnected ? trigger : button || $('marketTape')).focus({ preventScroll: true });
            window.scrollTo({ top, behavior: 'instant' });
        }
        updateJumps();
    }
    function openOverview(trigger) {
        if (overview.open || jumpBar.hidden || !market()) return;
        wallet.open = false;
        overviewOrigin = {
            top: scrollY, trigger, side: tapeSide.value, compactLimit: tapeLimit,
            row: [...$('marketTapeList').children].indexOf(trigger.closest('li')), count: market().trades.length
        };
        for (const { panel, slot } of overviewPanels) {
            slot.style.height = panel.getBoundingClientRect().height + 'px';
            slot.hidden = panel.hidden;
            panel.replaceWith(slot);
            $('overviewPanels').append(panel);
        }
        showPanel(lastPanel);
        tapeLimit = Math.max(overviewTapeLimit, tapeLimit);
        renderMarketTape(market());
        updateOverview(market());
        overview.showModal();
        if (!wideOverview.matches) overviewScroll.scrollTop = panelScroll.get(lastPanel) || 0;
    }
    $('openOverview').addEventListener('click', event => openOverview(event.currentTarget));
    for (const { button, panel } of overviewPanels) button.addEventListener('click', () => {
        if (!wideOverview.matches) panelScroll.set(lastPanel, overviewScroll.scrollTop);
        showPanel(panel.id);
    });
    wideOverview.addEventListener('change', () => { if (overview.open) showPanel(lastPanel); });
    $('closeOverview').addEventListener('click', () => closeOverview());
    overview.addEventListener('cancel', event => { event.preventDefault(); closeOverview(); });
    overview.addEventListener('close', () => { if (!overview.open) closeOverview(); });
    overview.addEventListener('click', event => {
        if (event.target !== overview) return;
        const r = overview.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeOverview();
    });
    function resetOverview() {
        closeOverview(false);
        lastPanel = 'marketChart';
        panelScroll.clear();
        $('overviewQuestion').textContent = $('overviewStats').textContent = $('overviewCount').textContent = '';
    }
    function scrollToSection(destination) {
        // Keep the question in context when returning from analytics, unless
        // the expanded conditions would push the outcomes below the fold.
        if (destination === $('marketOutcomes') && $('eventResult').hidden &&
            $('forecastIntro').offsetHeight < innerHeight * .36) destination = $('forecastIntro');
        destination.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    wallet.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !wallet.open) return;
        event.preventDefault();
        wallet.open = false;
        walletToggle.focus({ preventScroll: true });
    });
    window.visualViewport?.addEventListener('resize', updateTradeViewport);
    window.visualViewport?.addEventListener('scroll', updateTradeViewport);
    document.addEventListener('focusin', updateTradeViewport);
    document.addEventListener('focusout', () => requestAnimationFrame(updateTradeViewport));
    function node(tag, text, cls) {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        if (cls) element.className = cls;
        return element;
    }

    function positionEventDialog() {
        if (!eventDialog.open) return;
        if (phone.matches) {
            // Search can shrink the visible viewport without resizing the layout viewport.
            if (window.visualViewport) {
                const { height, offsetTop } = window.visualViewport;
                eventDialog.style.setProperty('--picker-height', height + 'px');
                eventDialog.style.setProperty('--picker-bottom', Math.max(0, innerHeight - offsetTop - height) + 'px');
            }
            return;
        }
        const rect = eventPicker.getBoundingClientRect();
        const { clientWidth, clientHeight } = document.documentElement;
        const gap = 8, edge = 12;
        const below = clientHeight - rect.bottom - gap - edge, above = rect.top - gap - edge;
        const placeBelow = below >= 270 || below >= above;
        eventDialog.style.setProperty('--event-room', Math.max(200, placeBelow ? below : above) + 'px');
        const top = placeBelow ? rect.bottom + gap : rect.top - gap - eventDialog.offsetHeight;
        const left = Math.max(edge, Math.min(rect.left, clientWidth - eventDialog.offsetWidth - edge));
        eventDialog.style.setProperty('--event-left', left + 'px');
        eventDialog.style.setProperty('--event-top', Math.max(edge, Math.min(top, clientHeight - eventDialog.offsetHeight - edge)) + 'px');
    }

    function renderEventList(markets, at) {
        $('pickerSearchBox').hidden = markets.length < 4;
        pickerClear.hidden = !pickerSearch.value;
        if (pickerSearch.value.trim()) markets = markets.filter(feed.matcher(pickerSearch.value));
        const info = markets.map(item => {
            const phase = M.status(item, at);
            const position = M.position(item, user.uid);
            const quantity = item.sides.reduce((sum, side) => sum + position[side], 0);
            const orders = phase === 'open' ? item.orders.filter(order => order.actor === user.uid).length : 0;
            return { phase, quantity, orders };
        });
        const version = JSON.stringify([selectedId, pickerSearch.value, markets.map((item, i) => [item.id, item.endAt, info[i]])]);
        if (eventListVersion === version) return;
        eventListVersion = version;
        const focusedId = document.activeElement?.dataset?.eventId;
        const scroll = eventList.scrollTop;
        const lists = ['Открытые', 'Ждут итога', 'Завершённые'].map(label => {
            const group = node('section', undefined, 'forecast-event-group');
            const list = node('ul');
            group.append(node('h3', label), list);
            return { group, list };
        });
        let restoreFocus;
        markets.forEach((item, i) => {
            const { phase, quantity, orders } = info[i];
            const button = node('button', undefined, 'forecast-event-choice');
            button.type = 'button';
            button.dataset.eventId = item.id;
            if (item.id === selectedId) button.setAttribute('aria-current', 'true');
            const detail = phase === 'open' ? (item.endAt === item.eventEnd ? 'До полуночи мск' : 'До ' + ledger.cutoff(item.endAt, item.date))
                : phase !== 'lock' ? phaseLabel(item, phase) : '';
            button.append(node('span', item.question, 'forecast-event-question'),
                node('span', date(item.date) + (detail ? ' · ' + detail : ''), 'forecast-event-caption'));
            if (pickerSearch.value.trim()) {
                const outcomes = feed.matchedOutcomes(item, pickerSearch.value);
                if (outcomes.length) button.append(node('span', 'Исход' + (outcomes.length > 1 ? 'ы' : '') + ' · ' +
                    outcomes.join(' / '), 'forecast-event-exposure'));
            }
            if ((phase === 'open' || phase === 'lock') && (quantity || orders)) {
                const exposure = [quantity && 'У тебя ' + shares(quantity), orders && 'Заявки · ' + orders].filter(Boolean).join(' · ');
                button.append(node('span', exposure, 'forecast-event-exposure'));
            }
            const row = node('li');
            row.append(button);
            lists[phase === 'open' ? 0 : phase === 'lock' ? 1 : 2].list.append(row);
            if (item.id === focusedId) restoreFocus = button;
        });
        eventList.replaceChildren(...lists.filter(({ list }) => list.childElementCount).map(({ group }) => group));
        if (!markets.length) {
            const empty = node('p', 'Совпадений нет. Введи часть вопроса или названия исхода.', 'forecast-footnote');
            empty.setAttribute('role','status');
            eventList.append(empty);
        }
        eventList.scrollTop = scroll;
        restoreFocus?.focus({ preventScroll: true });
        positionEventDialog();
    }

    function filterEvents() {
        if (!ready || !eventDialog.open) return;
        const at = now();
        eventList.scrollTop = 0;
        renderEventList(ledger.orderedMarkets(engine, at), at);
    }
    function clearPickerSearch() {
        pickerSearch.value = '';
        filterEvents();
        pickerSearch.focus();
    }
    pickerSearch.addEventListener('input', filterEvents);
    pickerClear.addEventListener('click', clearPickerSearch);
    pickerSearch.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape' && pickerSearch.value) {
            event.preventDefault();
            clearPickerSearch();
        } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
            event.preventDefault();
            const buttons = eventList.querySelectorAll('[data-event-id]');
            if (event.key === 'Enter' && buttons.length === 1) buttons[0].click();
            else buttons[0]?.focus();
        }
    });
    eventPicker.addEventListener('click', () => {
        if (busy || !ready || eventDialog.open) return;
        const at = now(), markets = ledger.orderedMarkets(engine, at);
        if (!markets.length) return;
        pickerSearch.value = '';
        renderEventList(markets, at);
        eventDialog.showModal();
        positionEventDialog();
        eventPicker.setAttribute('aria-expanded', 'true');
        eventList.querySelector('[aria-current="true"]')?.focus();
    });
    $('closeForecastEvents').addEventListener('click', () => eventDialog.close());
    eventDialog.addEventListener('click', e => {
        if (e.target !== eventDialog) return;
        const rect = eventDialog.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) eventDialog.close();
    });
    eventDialog.addEventListener('close', () => {
        pickerSearch.value = '';
        eventPicker.setAttribute('aria-expanded', 'false');
        if (!eventPicker.hidden && !eventPicker.disabled) eventPicker.focus({ preventScroll: true });
    });
    eventList.addEventListener('click', e => {
        const id = e.target.closest('[data-event-id]')?.dataset.eventId;
        if (!id || busy || !ready || !engine.markets.has(id)) return;
        eventDialog.close();
        if (id !== selectedId) {
            selectMarket(id);
            window.scrollTo({ top: 0, behavior: 'instant' });
        }
    });
    eventList.addEventListener('keydown', e => {
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        const buttons = [...eventList.querySelectorAll('[data-event-id]')];
        const index = buttons.indexOf(document.activeElement);
        if (index < 0) return;
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : index + (e.key === 'ArrowUp' ? -1 : 1);
        e.preventDefault();
        if (next === -1 && !$('pickerSearchBox').hidden) pickerSearch.focus();
        else buttons[next]?.focus();
    });
    window.addEventListener('resize', positionEventDialog);
    window.visualViewport?.addEventListener('resize', positionEventDialog);
    window.visualViewport?.addEventListener('scroll', positionEventDialog);

    function gate(title, body, action) {
        resetOverview();
        $('forecastShell').dataset.view = 'gate';
        $('openFeed').hidden = $('favoriteEvent').hidden = true;
        wallet.open = false;
        wallet.hidden = true;
        updateWalletSize();
        jumpBar.hidden = true;
        $('rankOpen').hidden = true;
        guide.setMarket(null, action === 'login' ? 'guest' : 'loading');
        $('accessGate').hidden = false;
        $('gameSurface').hidden = $('connectionNotice').hidden = true;
        eventPicker.hidden = true;
        if (eventDialog.open) eventDialog.close();
        $('roundState').textContent = '';
        $('roundState').removeAttribute('data-state');
        $('marketDeadline').hidden = true;
        renderHeading(null);
        $('eventResult').hidden = true;
        $('gateTitle').textContent = title;
        $('gateText').textContent = body;
        const button = $('gateAction');
        button.hidden = !action;
        if (action) {
            button.textContent = action === 'login' ? 'Войти' : 'Повторить';
            button.onclick = action === 'login' ? () => api.openLogin() : () => location.reload();
        }
    }
    function notice(text) {
        $('feedback').textContent = text;
    }

    function publishNoticeFeed(status) {
        window.dispatchEvent(new CustomEvent('almanion-forecast-feed', {
            detail: { uid: user?.uid, engine: status === 'ready' ? engine : undefined, status }
        }));
    }

    function syncSnapshot(snapshot) {
        try { engine = readLedger(snapshot); }
        catch {
            clearMarket();
            gate('Не удалось сверить журнал', 'Торги приостановлены на этом устройстве. Загрузи данные заново.', 'retry');
            publishNoticeFeed('error');
            return false;
        }
        ready = true;
        paint();
        publishNoticeFeed('ready');
        return true;
    }

    function clearMarket() {
        resetOverview();
        desk.reset();
        $('tradeImpact').replaceChildren();
        $('reviewImpact').replaceChildren();
        clearTimeout(connectionTimer);
        if (review.open) review.close();
        reviewedOrder = null; receivedOrder = ''; receiptCheck = null;
        $('reviewRetry').hidden = true;
        for (const id of ['reviewEvent', 'reviewOrder', 'reviewQuote', 'reviewSummary', 'reviewStatus']) $(id).replaceChildren();
        closeTradeSheet(false);
        outcomesVersion = walletVersion = bookVersion = tapeVersion = '';
        pendingDestination = true;
        tapeLimit = initialTapeLimit;
        $('eventCalculation').open = false;
        resetShare();
        for (const id of ['walletBalances', 'walletEventOrders', 'walletOtherList', 'walletFinishedList']) $(id).replaceChildren();
        creatorOff?.(); creatorOff = undefined;
        setCreatorAccess(false);
        if (feedOff) feedOff();
        feedOff = undefined;
        epoch++; ready = busy = false; selectedId = null; readLedger = ledger.createReader(); engine = M.create(); ticket = pendingSnapshot = null;
        feed.reset();
        chart.reset();
        ranking.reset();
        resetDraft(); expandBook(false); toggleCriteria(false);
        $('forecastAdminLink').href = 'admin.html#forecasts';
        $('feedback').textContent = $('orderFeedback').textContent = '';
        for (const id of ['eventResultTitle', 'eventResultTime', 'eventResultNote', 'eventResultSummary', 'eventResultAmounts', 'walletOutcome']) $(id).replaceChildren();
        $('eventResultSource').removeAttribute('href');
        $('eventResultTime').removeAttribute('datetime');
        if (eventDialog.open) eventDialog.close();
        eventList.replaceChildren();
        pickerSearch.value = '';
        eventListVersion = '';
        for (const id of ['outcomeList', 'tradeHistory', 'myOrders', 'orderHistory', 'bookAsks', 'bookBids',
            'marketTapeList', 'tapeSide', 'tapeSideLabel', 'tapeSummary', 'tapeCount', 'submitSummary']) $(id).replaceChildren();
    }

    const creatorDialog = $('forecastCreatorDialog'), createButton = $('forecastCreate');
    let canCreate = false, creatorOff, composer, proposal;
    function editProposal(command = null) {
        proposal = command;
        composer?.cancelClear();
        $('adminFeedback').textContent = '';
        $('createRound').hidden = !!command;
        $('creatorPreview').hidden = !command;
        $('creatorExisting').hidden = true;
        if (command) window.renderForecastPreview(command);
        else for (const id of ['creatorQuestion', 'creatorCondition', 'creatorTiming', 'creatorAnswers']) $(id).replaceChildren();
        if (creatorDialog.open) {
            creatorDialog.scrollTop = 0;
            $(command ? 'creatorQuestion' : 'eventTemplate').focus({ preventScroll: true });
        }
    }

    function updateCreator(markets) {
        createButton.hidden = !canCreate || !ready;
        createButton.disabled = busy;
        if (!creatorDialog.open) return;
        composer.render(markets, busy, connected);
        $('creatorClose').disabled = $('creatorEdit').disabled = busy;
        $('creatorPublish').disabled = busy || !connected;
        if (!connected) $('adminFeedback').textContent = 'Нет связи. Публикация будет доступна после подключения.';
        else if ($('adminFeedback').textContent.startsWith('Нет связи.')) $('adminFeedback').textContent = '';
    }

    function setCreatorAccess(granted, discard = false) {
        canCreate = granted;
        createButton.hidden = !canCreate || !ready;
        if (canCreate) {
            composer ??= window.createForecastComposer({
                now, send: editProposal,
                onDraftChange: dirty => {
                    createButton.textContent = dirty ? 'Продолжить черновик' : '+ Создать прогноз';
                },
                selectMarket: id => {
                    $('creatorExisting').dataset.event = id;
                    $('creatorExisting').hidden = false;
                }
            });
            composer.connect(user.uid);
        } else if (composer) {
            if (creatorDialog.open) creatorDialog.close();
            composer.disconnect(discard);
            editProposal();
        } else if (discard) window.createForecastComposer.forgetDraft();
    }

    createButton.addEventListener('click', () => {
        if (busy || !ready || !canCreate) return;
        editProposal();
        creatorDialog.showModal();
        updateCreator(ledger.orderedMarkets(engine, now()));
        $('eventTemplate').focus({ preventScroll: true });
    });
    creatorDialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    $('creatorExisting').addEventListener('click', () => {
        creatorDialog.close();
        openFromFeed($('creatorExisting').dataset.event);
    });
    $('createRound').addEventListener('input', () => {
        if (connected) $('adminFeedback').textContent = '';
        $('creatorExisting').hidden = true;
    });
    $('creatorClose').addEventListener('click', () => creatorDialog.close());
    $('creatorEdit').addEventListener('click', () => editProposal());
    $('creatorPublish').addEventListener('click', () => {
        if (!proposal || busy || !canCreate || !creatorDialog.open) return;
        // Re-run validation against the latest ledger and deadline after preview.
        if (connected && composer.canPublish(proposal)) send(proposal);
    });

    function subscribe() {
        gate('Загружаем рынок…', 'Получаем заявки и сделки класса.');
        const session = epoch;
        connectionTimer = setTimeout(() => {
            if (session === epoch && !ready) {
                gate('Нет ответа сервера', 'Продолжим, как только появится подключение.', 'retry');
                publishNoticeFeed('error');
            }
        }, 8000);
        if (user.uid !== M.OWNER) {
            const role = api.database.ref('adminRoles/' + user.uid + '/forecastCreator');
            const changed = snap => {
                if (session !== epoch) return;
                const granted = snap?.val() === true;
                // Only discard the draft on confirmed revocation, never on a read error.
                setCreatorAccess(granted, !!snap && !granted);
            };
            creatorOff = () => role.off('value', changed);
            role.on('value', changed, () => changed(null));
        }
        const query = api.database.ref('physicsForecast/events').orderByChild('n');
        const loaded = snapshot => {
            if (session !== epoch) return;
            if (busy) { pendingSnapshot = snapshot; return; }
            try { syncSnapshot(snapshot); }
            catch {
                clearMarket(); gate('Не удалось прочитать рынок', 'Обнови данные, чтобы продолжить.', 'retry');
                publishNoticeFeed('error');
            }
        };
        feedOff = () => query.off('value', loaded);
        query.on('value', loaded, () => {
            if (session !== epoch) return;
            clearMarket(); gate('Рынок недоступен', 'Проверь подключение и доступ к игре.', 'retry');
            publishNoticeFeed('error');
        });
    }

    function activate(account) {
        if (!account || account.isAnonymous || (user && user.uid !== account.uid)) window.createForecastComposer.forgetDraft();
        clearMarket();
        user = account && !account.isAnonymous ? account : null;
        tradeDrafts.activate(user?.uid);
        $('forecastAdminLink').hidden = user?.uid !== M.OWNER;
        if (!user) {
            gate('Войди, чтобы открыть рынок', 'На старте — 100 бесплатных виртуальных очков на прогнозы класса.', 'login');
            return;
        }
        subscribe();
    }

    const suffix = side => side[0].toUpperCase() + side.slice(1);
    function renderOutcomes(m, phase) {
        const open = phase === 'open', key = m.id + ':' + open;
        const list = $('outcomeList');
        if (outcomesVersion !== key) {
            outcomesVersion = key;
            list.replaceChildren(...m.sides.map(side => {
                const row = node('li'), name = m.answers[side];
                const choice = node(open ? 'button' : 'div', undefined, 'forecast-outcome');
                if (open) choice.type = 'button';
                choice.dataset.outcome = side;
                choice.toggleAttribute('data-long', name.length > 26);
                choice.style.setProperty('--outcome', 'var(--' + side + ')');
                const label = node('span', undefined, 'forecast-outcome-label');
                label.append(node('span', name, 'forecast-outcome-name'), node('small', '', 'forecast-outcome-position'));
                choice.append(label, node('strong', '', 'forecast-outcome-value'));
                if (open) choice.append(node('span', '', 'forecast-outcome-ask'));
                row.append(choice);
                return row;
            }));
            $('bookSide').replaceChildren(...m.sides.map(side => new Option(m.answers[side], side)));
        }
        const estimate = !m.trades.length ? 'Оценка до первой сделки' : open ? 'Оценка рынка' : 'Оценка при закрытии';
        $('outcomesEstimate').title = estimate;
        $('outcomesEstimate').setAttribute('aria-label', estimate);
        $('outcomesAsk').hidden = !open;
        $('marketOutcomes').classList.toggle('is-closed', !open);
        const pos = M.position(m, user.uid);
        for (const choice of list.querySelectorAll('[data-outcome]')) {
            const side = choice.dataset.outcome;
            const percentage = percentFmt.format(m.series[side].at(-1).p) + '%';
            const holding = pos[side] ? (open || phase === 'lock' ? 'У тебя ' : 'Было ') + shares(pos[side]) : '';
            choice.querySelector('.forecast-outcome-position').textContent = holding;
            choice.querySelector('.forecast-outcome-value').textContent = percentage;
            if (open) {
                const price = choice.querySelector('.forecast-outcome-ask');
                const { available, quote } = quoteLabel(m, 'buy', side);
                price.textContent = quote;
                price.classList.toggle('is-unavailable', !available);
                choice.setAttribute('aria-label', [m.answers[side], holding, estimate + ' ' + percentage,
                    available ? 'Купить от ' + quote + ' за долю' : quote].filter(Boolean).join('. '));
                choice.disabled = busy;
                if (side === tradeForm.elements.side.value && (!phone.matches || $('tradeDraft').hidden || choseOutcome)) choice.setAttribute('aria-current', 'true');
                else choice.removeAttribute('aria-current');
            }
        }
    }

    function bookLevel({ bookPrice, bookAction } = {}) {
        if (!bookPrice || book.hidden) return null;
        return book.querySelector('[data-book-price="' + bookPrice + '"][data-book-action="' + bookAction + '"]');
    }

    function renderBook(m, phase) {
        book.hidden = phase !== 'open';
        bookJump.hidden = book.hidden;
        if (phase !== 'open') return;
        const selected = $('bookSide').value, lanes = [['bookBids', 'bid', 'sell'], ['bookAsks', 'ask', 'buy']];
        const label = m.answers[selected];
        $('bookSideLabel').textContent = label;
        $('bookSideLabel').parentElement.toggleAttribute('data-long', label.length > 12);
        const books = lanes.map(([id, lane, action]) => {
            const levels = new Map();
            for (const order of M.ranked(m, lane, selected)) {
                const price = M.quotePrice(order, selected);
                levels.set(price, (levels.get(price) || 0) + order.qty);
            }
            return { id, action, levels };
        });
        const version = JSON.stringify([m.id, selected, busy, books.map(({ levels }) => [...levels])]);
        if (bookVersion === version) return;
        bookVersion = version;
        const focused = document.activeElement?.dataset;
        for (const { id, action, levels } of books) {
            let cumulative = 0;
            const depth = [...levels.values()].reduce((sum, qty) => sum + qty, 0);
            const rows = Array.from(levels, ([price, qty]) => {
                cumulative += qty;
                const row = node('tr'), priceCell = node('td'), quantity = node('td');
                const control = node('button', priceInput(price), 'forecast-level');
                control.type = 'button';
                control.dataset.bookPrice = String(price);
                control.dataset.bookAction = action;
                control.disabled = busy;
                control.setAttribute('aria-label', (action === 'buy' ? 'Купить' : 'Продать') + ' по ' + points(price));
                const bar = node('span', undefined, 'forecast-depth');
                bar.setAttribute('aria-hidden', 'true');
                row.style.setProperty('--depth', (100 * cumulative / depth).toFixed(1) + '%');
                quantity.append(bar, node('span', fmt.format(qty)));
                if (cumulative > qty) {
                    const total = node('small', 'всего ' + fmt.format(cumulative), 'forecast-book-total');
                    total.title = 'Долей на этом уровне и по более выгодной цене';
                    quantity.append(total);
                }
                priceCell.append(control);
                row.append(priceCell, quantity);
                return row;
            });
            const empty = id === 'bookBids' ? 'Пока нет покупателей' : 'Пока нет продавцов';
            if (!rows.length) {
                const row = node('tr'), cell = node('td', empty, 'forecast-book-empty');
                cell.colSpan = 2; row.append(cell); rows.push(row);
            }
            $(id).replaceChildren(...rows);
        }
        if (focused?.bookPrice && !busy) {
            const control = bookLevel(focused);
            (control || $('bookSide')).focus({ preventScroll: true });
        }
        moreBookLevels.hidden = books.every(({ levels }) => levels.size <= 6);
    }

    function expandBook(expanded) {
        book.toggleAttribute('data-expanded', expanded);
        moreBookLevels.setAttribute('aria-expanded', String(expanded));
        moreBookLevels.textContent = expanded ? 'Свернуть уровни цен' : 'Все уровни цен';
    }

    const tapeSide = $('tapeSide');
    function tapeTrades(m) {
        return tapeSide.value === 'all' ? m.trades : m.trades.filter(trade => trade.side === tapeSide.value);
    }
    function renderMarketTape(m) {
        if (tapeSide.dataset.market !== m.id || !tapeSide.options.length) {
            tapeSide.dataset.market = m.id;
            tapeSide.replaceChildren(new Option('Все исходы', 'all'), ...m.sides.map(side => new Option(m.answers[side], side)));
            tapeLimit = initialTapeLimit;
        }
        const trades = tapeTrades(m), last = trades.slice(-tapeLimit).reverse();
        const version = JSON.stringify([m.id, m.phase, m.trades.length, tapeSide.value, tapeLimit,
            last.map(({ at, side, qty, price }) => [at, side, qty, price])]);
        if (version === tapeVersion) return;
        tapeVersion = version;
        $('tapeCount').textContent = fmt.format(m.trades.length);
        $('tapeFilters').hidden = !m.trades.length;
        $('tapeSideLabel').textContent = tapeSide.selectedOptions[0].textContent;
        $('tapeSideLabel').parentElement.toggleAttribute('data-long', $('tapeSideLabel').textContent.length > 12);
        $('tapeSummary').textContent = 'Показано ' + last.length + ' из ' + trades.length;
        $('marketTapeEmpty').textContent = tapeSide.value === 'all'
            ? 'По этому прогнозу пока нет сделок.' : 'По этому исходу пока нет сделок.';
        $('marketTapeList').replaceChildren(...last.map(trade => {
            const row = node('li'), time = node('time', stampFmt.format(trade.at) + ' мск');
            row.dataset.outcome = trade.side;
            row.style.setProperty('--outcome', 'var(--' + trade.side + ')');
            time.dateTime = new Date(trade.at).toISOString();
            const outcome = node('strong', m.answers[trade.side], 'forecast-tape-outcome');
            const price = node('b', points(trade.price), 'forecast-tape-price');
            price.title = 'Цена одной доли';
            const inspect = node('button', '', 'forecast-tape-chart');
            inspect.type = 'button';
            inspect.title = 'Показать сделку на графике';
            inspect.setAttribute('aria-label', [inspect.title, outcome.textContent, price.textContent, shares(trade.qty), time.textContent].join(' · '));
            inspect.setAttribute('aria-controls', 'marketChart');
            inspect.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 16V4m0 12h14M6 12l4-5 3 2 4-6"/></svg>';
            inspect.addEventListener('click', () => {
                if (!overview.open) openOverview(inspect);
                if (!overview.open) return;
                if (!wideOverview.matches) panelScroll.set(lastPanel, overviewScroll.scrollTop);
                showPanel('marketChart');
                chart.inspectTrade(trade);
                $('chartCursor').focus({ preventScroll: true });
                $('probChart').scrollIntoView({ block: 'center', behavior: 'instant' });
            });
            row.append(outcome, price, time, node('small', shares(trade.qty)), inspect);
            return row;
        }));
        $('marketTapeStatus').hidden = m.phase !== 'void' || !last.length;
        $('marketTapeEmpty').hidden = Boolean(last.length);
        $('marketTapeMore').hidden = trades.length <= (overviewOrigin ? overviewTapeLimit : initialTapeLimit);
        $('marketTapeMore').textContent = tapeLimit >= trades.length ? 'Свернуть' : 'Показать ещё';
    }

    tapeSide.addEventListener('change', () => {
        tapeLimit = overviewOrigin ? overviewTapeLimit : initialTapeLimit;
        renderMarketTape(market());
    });
    $('marketTapeMore').addEventListener('click', () => {
        const m = market();
        const count = tapeTrades(m).length, collapse = tapeLimit >= count;
        const firstPage = overviewOrigin ? overviewTapeLimit : initialTapeLimit;
        tapeLimit = collapse ? firstPage : Math.min(count, tapeLimit + 10);
        renderMarketTape(m);
        if (collapse) $('marketTapeMore').scrollIntoView({ block: 'nearest' });
    });

    function renderHistory(m, trades = M.participantTrades(m, user.uid)) {
        const rows = trades.slice(-historyLimit).reverse().map(t => {
            const { action, side, price } = t;
            const row = node('div', undefined, 'forecast-row');
            const info = node('div'); info.append(node('b', (action === 'buy' ? 'Покупка' : 'Продажа') + ' · ' + m.answers[side]),
                node('small', stampFmt.format(t.at) + ' мск · ' + shares(t.qty) + ' по ' + points(price)));
            row.append(info, node('strong', (m.phase === 'void' ? 'Отменено · ' : action === 'buy' ? 'Списано ' : 'Получено ') + points(price * t.qty))); return row;
        });
        $('tradeHistory').replaceChildren(...(rows.length ? rows : [node('p', 'В этом прогнозе у тебя пока нет сделок.', 'forecast-footnote')]));
        $('moreTrades').hidden = trades.length <= historyLimit;
        $('walletTradeCount').textContent = fmt.format(trades.length);
    }

    function resetDraft() {
        tradeDrafts.leave();
        choseOutcome = false;
        tradeForm.reset();
        tradeForm.elements.side.value = 'yes';
        buyQuantity = $('quantity').value;
        ticket = null;
    }

    function draftOrder() {
        const { action, side } = tradeForm.elements;
        const mode = execution.value;
        return { kind: 'order', day: selectedId, actor: user.uid, action: action.value, side: side.value, mode,
            limit: mode === 'limit' ? readPoints($('limitPrice').value) : action.value === 'buy' ? 99 : 1 };
    }

    function firstOffer(m, action, side) {
        return M.ranked(m, action === 'buy' ? 'ask' : 'bid', side)[0];
    }

    function bestPrice(m, action, side) {
        const best = firstOffer(m, action, side);
        return best ? M.quotePrice(best, side) : null;
    }

    function quoteLabel(m, action, side) {
        const best = firstOffer(m, action, side);
        const buy = action === 'buy';
        if (!best) return { available: false, quote: buy ? 'Нет продавцов' : 'Нет покупателей' };
        if (best.actor === user.uid) return { available: false, quote: 'Твоя заявка' };
        return { available: true, quote: points(M.quotePrice(best, side)) };
    }

    function freeShares(m, side, at) {
        return M.position(m, user.uid)[side] - M.held(m, user.uid, at)[side];
    }

    function suggestPrice() {
        const { action, side } = tradeForm.elements;
        const m = market();
        $('limitPrice').value = priceInput(bestPrice(m, action.value, side.value) ?? Math.round(m.marks[side.value]));
    }

    function sizePresets(order, byBudget, free, maximum, disabled) {
        const sell = order.action === 'sell';
        const current = byBudget ? readPoints($('budget').value) : $('quantity').valueAsNumber;
        const sizes = sell ? [1, Math.floor(free / 4), Math.floor(free / 2)] : byBudget ? [100, 500, 1000] : [1, 5, 10];
        const names = sell ? ['1 доля', '25%', '50%'] : sizes.map(size => byBudget ? points(size) : shares(size));
        sizes.push(maximum);
        names.push(sell && free === maximum ? 'Все' : 'Макс.');
        const buttons = $('sizePresets').querySelectorAll('button');
        sizes.forEach((size, i) => {
            const button = buttons[i];
            const isMax = i === sizes.length - 1;
            button.hidden = !isMax && (size === maximum || (sell && (size < 1 || size > maximum || sizes.indexOf(size) !== i)));
            button.disabled = disabled || !size || size > maximum;
            button.dataset.value = String(size);
            button.textContent = names[i];
            const exact = byBudget ? points(size) : shares(size);
            button.title = exact;
            button.setAttribute('aria-label', names[i] === exact ? exact : names[i] + ' · ' + exact);
            button.setAttribute('aria-pressed', String(size > 0 && size === current));
        });
    }

    function quoteRow(label, value) {
        const row = node('div', undefined, 'forecast-quote-row');
        row.append(node('span', label), node('strong', value));
        return row;
    }
    function showEstimate(order, plan, free, unusedLimit) {
        const buy = order.action === 'buy';
        const average = plan.filled ? plan.cash / plan.filled : 0;
        const rows = plan.filled
            ? [quoteRow((buy ? 'К оплате сейчас' : 'К получению сейчас') + ' · ' + shares(plan.filled), points(plan.cash)),
                quoteRow('Средняя цена за долю', (Number.isInteger(average) ? '' : '≈ ') + points(average))]
            : [quoteRow('Сразу исполнится', '0 долей')];
        if (unusedLimit > 0) rows.push(quoteRow('Из лимита останется', points(unusedLimit)));
        if (plan.left) {
            if (buy) rows.push(quoteRow('В резерв на ' + shares(plan.left, true), points(plan.reserved)));
            else rows.push(quoteRow('Доли в резерве', shares(plan.left)),
                quoteRow('При продаже остатка', 'от ' + points(plan.left * order.limit)));
        }
        if (buy && order.mode === 'limit' && order.qty * order.limit > plan.cash + plan.reserved) {
            rows.push(quoteRow('Максимум за всю заявку', points(order.qty * order.limit)));
        }
        if (buy && plan.filled) {
            const payout = plan.filled * 100;
            const gain = quoteRow('Прибыль при победе', '+' + points(payout - plan.cash));
            gain.dataset.result = 'gain';
            rows.push(quoteRow(plan.left ? 'Выплата за купленные доли при победе' : 'Выплата при победе', points(payout)), gain);
        } else if (!buy) {
            rows.push(quoteRow('Останется свободных долей', String(free - order.qty)));
        }
        $('quotePreview').replaceChildren(...rows);
    }

    function quoteForSize(order, at, byBudget, balance, maxQty, maxValue) {
        if (order.mode === 'limit' && !(order.limit >= 1 && order.limit <= 99)) {
            return { error: 'price', message: 'Введи цену от 0,01 до 0,99 очка.' };
        }
        if (byBudget) {
            const budget = readPoints($('budget').value);
            if (order.mode === 'market' && bestPrice(market(), 'buy', order.side) === null) return { error: 'depth' };
            if (!Number.isFinite(budget) || budget < 1) return { error: 'budget', message: 'Введи сумму в очках с точностью до сотых.' };
            if (budget > balance) return { error: 'cash', message: 'На покупку доступно ' + points(balance) };
            order.qty = budget >= maxValue ? maxQty : M.maxOrderSize(engine, order, at, budget);
            if (!order.qty) {
                const one = M.preview(engine, { ...order, qty: 1 }, at);
                return one.error ? one : { error: 'budget', message: 'На одну долю нужно ' + points(order.mode === 'limit' ? order.limit : one.cash) };
            }
        } else order.qty = $('quantity').valueAsNumber;
        return M.preview(engine, order, at);
    }

    function showQuoteError(plan, order, byBudget, maxValue, maxQty) {
        const { error } = plan;
        let message = plan.message || M.errors[error];
        if (error === 'depth') {
            const side = '«' + market().answers[order.side] + '»', buy = order.action === 'buy';
            if (bestPrice(market(), order.action, order.side) === null) {
                message = 'Сейчас никто не ' + (buy ? 'продаёт' : 'покупает') + ' доли ' + side + '.';
            } else if (maxQty > 0) {
                message = 'Сейчас можно ' + (buy ? 'купить ' : 'продать ') + shares(maxQty, true) + ' ' + side + '.';
            } else message = 'Сейчас не хватает предложений на весь выбранный объём.';
        }
        $('quotePreview').textContent = message;
        const canResize = maxValue > 0 && ['depth', 'shares', 'cash', 'own', 'size'].includes(error);
        $('useCapacity').hidden = !canResize;
        if (canResize) $('useCapacity').textContent = 'Выбрать ' + (byBudget ? points(maxValue) : shares(maxValue, true));
        $('useLimit').hidden = error !== 'depth' || order.mode !== 'market';
        $('explainDepth').hidden = error !== 'depth';
        $('explainDepth').disabled = false;
        $('showOrders').hidden = error !== 'reserved' && error !== 'own';
        $('buyInstead').hidden = error !== 'empty';
        $('buyInstead').textContent = 'Купить «' + market().answers[order.side] + '»';
        $('quoteActions').hidden = !Array.from($('quoteActions').children).some(control => !control.hidden);
    }

    function renderTicket() {
        const m = market();
        if (!ready || !m || !user) return;
        const at = now(), order = draftOrder(), buy = order.action === 'buy';
        const open = M.status(m, at) === 'open', disabled = !open || !connected || busy;
        const byBudget = buy && $('buyUnit').value === 'points';
        const free = freeShares(m, order.side, at), balance = M.available(engine, user.uid, selectedId, at);
        const emptySale = !buy && !free, own = M.position(m, user.uid)[order.side];
        const maxQty = open && !emptySale ? M.maxOrderSize(engine, order, at, byBudget ? balance : Infinity) : 0;
        let maxValue = maxQty;
        if (byBudget && maxQty) maxValue = order.mode === 'limit' ? maxQty * order.limit : M.preview(engine, { ...order, qty: maxQty }, at).cash;
        const preview = $('quotePreview'), submit = $('placeOrder');
        const summary = $('submitSummary');
        summary.hidden = true;
        summary.textContent = '';
        ticket = null;
        $('tradeImpact').hidden = true;
        $('ticketOutcome').textContent = m.answers[order.side];
        $('ticketOutcome').style.setProperty('--outcome', 'var(--' + order.side + ')');
        $('closeTradeSheet').disabled = busy;
        $('changeOutcome').disabled = busy;
        $('changeOutcome').hidden = !open;
        for (const group of tradeForm.querySelectorAll('fieldset')) {
            group.hidden = !open;
            group.disabled = disabled;
        }
        $('limitField').hidden = order.mode !== 'limit' || emptySale || !open;
        $('limitPrice').disabled = disabled || $('limitField').hidden;
        $('limitLabel').textContent = buy ? 'Максимальная цена за долю, оч.' : 'Минимальная цена за долю, оч.';
        $('sizeFields').hidden = emptySale || !open;
        $('buyUnit').hidden = !buy;
        $('buyUnit').disabled = disabled;
        $('sellUnit').hidden = buy;
        $('budget').hidden = !byBudget; $('budget').disabled = disabled || !byBudget;
        $('quantity').hidden = byBudget; $('quantity').disabled = disabled || byBudget || emptySale;
        const quantity = $('quantity').valueAsNumber;
        if (!buy) $('sellUnit').textContent = shareForms[plurals.select(quantity)] || 'долей';
        $('fewerShares').hidden = $('moreShares').hidden = byBudget;
        $('fewerShares').disabled = disabled || !(quantity > 1);
        $('moreShares').disabled = disabled || !maxQty || quantity >= maxQty;
        $('sizeLabel').htmlFor = byBudget ? 'budget' : 'quantity';
        $('sizeLabel').textContent = byBudget ? 'Лимит покупки' : 'Количество долей';
        const saleBalance = maxQty > 0 && maxQty < free ? 'Свободно ' + free + ' · за раз до ' + maxQty : 'Свободно ' + free + ' из ' + own;
        $('sizeAvailable').textContent = buy ? 'Доступно ' + points(balance) : saleBalance;
        const ask = quoteLabel(m, 'buy', order.side), bid = quoteLabel(m, 'sell', order.side);
        $('ticketBuyPrice').textContent = ask.available ? 'от ' + ask.quote + ' за долю' : ask.quote;
        $('ticketSellPrice').textContent = bid.available ? 'до ' + bid.quote + ' за долю' : bid.quote;
        sizePresets(order, byBudget, free, maxValue, disabled);
        submit.disabled = true; submit.hidden = !open || emptySale;
        submit.textContent = busy ? 'Отправляем…' : buy ? 'Проверить покупку' : 'Проверить продажу';
        $('quoteActions').hidden = true;
        if (!open) { preview.replaceChildren(); return; }
        if (emptySale) {
            const message = own ? 'Все доли «' + market().answers[order.side] + '» уже выставлены на продажу.' : 'У тебя пока нет долей «' + market().answers[order.side] + '».';
            showQuoteError({ error: own ? 'reserved' : 'empty', message }, order, byBudget, maxValue, maxQty);
            return;
        }
        const plan = quoteForSize(order, at, byBudget, balance, maxQty, maxValue);
        if (plan.error) { showQuoteError(plan, order, byBudget, maxValue, maxQty); return; }
        if (order.mode === 'market') {
            order.limit = plan.fills.at(-1).price;
            order.totalLimit = plan.cash;
        }
        ticket = order;
        submit.disabled = disabled;
        if (!busy && plan.left) submit.textContent = 'Проверить заявку';
        const unusedLimit = byBudget ? readPoints($('budget').value) - plan.cash - plan.reserved : 0;
        // Keep the actual fill distinct from a resting limit order in the phone footer.
        const parts = [];
        if (plan.filled) parts.push(shares(plan.filled) + ' · ' + (buy ? '−' : '+') + points(plan.cash));
        if (plan.left) parts.push('В резерв ' + (buy ? points(plan.reserved) + ' за ' + shares(plan.left, true)
            : shares(plan.left) + ' · при продаже от ' + points(plan.left * order.limit)));
        summary.textContent = withUnits(parts.join('  /  '));
        summary.hidden = false;
        showEstimate(order, plan, free, unusedLimit);
        desk.impact($('tradeImpact'), m, user.uid, order, plan);
    }

    function settlementText(phase, result) {
        if (phase === 'lock') return 'Торги завершены. Ждём объявления результата.';
        if (phase === 'void') {
            if (result.refund) return 'Возвращено ' + points(result.refund);
            if (result.reversed) return 'Отменён доход по событию · ' + points(result.reversed);
            return 'Баланс по событию восстановлен.';
        }
        if (result) return 'Выплата ' + points(result.payout) + ' · результат ' + signedPoints(result.net);
        return '';
    }
    const signedPoints = value => (value > 0 ? '+' : '') + points(value);

    function renderResult(m, phase, trades) {
        const { note, url, at } = m.resolution || {}, result = M.settlement(m, user.uid);
        const winner = m.answers[phase];
        $('eventResultTitle').textContent = winner ? 'Итог · ' + winner : phaseLabel(m, phase);
        $('eventResultSummary').textContent = result && !trades.length ? 'У тебя не было сделок по этому прогнозу.'
            : settlementText(phase, result);
        const detail = $('eventResultNote'), source = $('eventResultSource'), calculation = $('eventCalculation');
        detail.textContent = note || '';
        detail.hidden = !note;
        source.hidden = !url;
        if (url) source.href = url;
        else source.removeAttribute('href');
        const resolvedAt = $('eventResultTime');
        resolvedAt.hidden = at === undefined;
        if (at !== undefined) {
            resolvedAt.dateTime = new Date(at).toISOString();
            resolvedAt.textContent = stampFmt.format(at) + ' мск';
        }
        calculation.hidden = !result || !trades.length;
        if (calculation.hidden) return;
        let spent = 0, earned = 0;
        for (const trade of trades) {
            if (trade.action === 'buy') spent += trade.qty * trade.price;
            else earned += trade.qty * trade.price;
        }
        const rows = [['Потрачено на покупки', points(spent)], ['Получено от продаж', points(earned)]];
        if (winner) rows.push(['Выигравшие доли', shares(result.qty)], ['Выплата за доли', points(result.payout)]);
        else rows.push(result.reversed ? ['Возвращено из дохода', points(result.reversed)] : ['Возврат на баланс', points(result.refund)]);
        rows.push(['Результат по прогнозу', signedPoints(result.net)]);
        $('eventResultAmounts').replaceChildren(...rows.map(([term, value]) => {
            const row = node('div');
            row.append(node('dt', term), node('dd', value));
            return row;
        }));
    }

    function walletHoldings({ item, phase, pos, reserve, sales }) {
        if (phase !== 'open' && phase !== 'lock') return [];
        return item.sides.filter(side => pos[side] > 0).map(side => {
            const holding = node('div'), value = node('dd'), quantity = node('span', String(pos[side]));
            holding.dataset.holding = side;
            holding.style.setProperty('--outcome', 'var(--' + side + ')');
            if (item.id === selectedId) quantity.id = 'wallet' + suffix(side);
            value.append(quantity, node('small', ' ' + shareForms[plurals.select(pos[side])]));
            holding.append(node('dt', item.answers[side]), value);
            if (reserve[side]) holding.append(node('dd', 'В продаже ' + shares(reserve[side]), 'forecast-reserve'));
            if (phase === 'open' && pos[side] > reserve[side]) {
                const quote = sales[side];
                const sell = node('button', quote?.error === 'own' ? 'К встречной заявке' : !connected || quote?.qty ? 'Продать' : 'Выставить заявку');
                sell.type = 'button'; sell.dataset.sell = side; sell.dataset.market = item.id;
                sell.setAttribute('aria-label', sell.textContent === 'Продать'
                    ? 'Продать доли «' + item.answers[side] + '»' : sell.textContent + ' · ' + item.answers[side]);
                sell.disabled = busy || !connected;
                const estimate = node('dd', undefined, 'forecast-sale-estimate');
                const label = !quote ? 'Оценка недоступна без связи'
                    : quote.qty ? (quote.qty === quote.free ? 'Сразу · ' + shares(quote.qty) : 'Сразу · ' + quote.qty + ' из ' + quote.free + ' долей')
                    : quote.error === 'own' ? 'Сначала сними встречную заявку' : 'Сейчас нет покупателей';
                estimate.append(node('small', label));
                if (quote?.qty) estimate.append(node('strong', '≈ ' + points(quote.cash)));
                const action = node('dd', undefined, 'forecast-sale-action');
                action.append(sell);
                holding.append(estimate, action);
            }
            return holding;
        });
    }

    function walletOrderButtons({ item, orders }) {
        return orders.map(order => {
            const buy = order.action === 'buy';
            const label = buy ? 'Резерв ' + points(order.qty * order.limit) : 'В продаже ' + shares(order.qty);
            const button = node('button', label + ' · ' + item.answers[order.side]);
            button.type = 'button'; button.dataset.walletOrder = order.id; button.dataset.market = item.id;
            button.disabled = busy;
            return button;
        });
    }

    function walletGroup(entry) {
        const { item, phase } = entry;
        const group = node('section', undefined, 'forecast-wallet-event');
        const holdings = node('dl'), orders = node('div', undefined, 'forecast-wallet-orders');
        const open = node('button', 'Открыть событие');
        open.type = 'button'; open.dataset.walletEvent = item.id; open.disabled = busy;
        holdings.append(...walletHoldings(entry)); orders.append(...walletOrderButtons(entry));
        group.append(node('h4', item.question), holdings,
            node('p', settlementText(phase, M.settlement(item, user.uid)), 'forecast-footnote'), orders, open);
        return group;
    }

    function renderWallet(markets, at) {
        const entries = markets.map(item => {
            const phase = M.status(item, at), pos = M.position(item, user.uid), reserve = M.held(item, user.uid, at);
            const orders = phase === 'open' ? item.orders.filter(order => order.actor === user.uid) : [];
            const sales = {};
            if (phase === 'open' && connected) {
                for (const side of item.sides) {
                    if (pos[side] > reserve[side]) sales[side] = M.instantSale(engine, item, user.uid, side, at);
                }
            }
            return { item, phase, pos, reserve, orders, sales };
        });
        const current = entries.find(({ item }) => item.id === selectedId);
        const active = [], finished = [];
        for (const entry of entries) {
            const { item, phase, orders } = entry;
            if (entry === current) continue;
            const hasPreviousOrder = phase !== 'open' && [...item.orderHistory.values()].some(order => order.actor === user.uid);
            if (!orders.length && !item.positions.has(user.uid) && !hasPreviousOrder) continue;
            (phase === 'open' || phase === 'lock' ? active : finished).push(entry);
        }
        $('walletCashLabel').textContent = current ? 'Доступно здесь' : 'Доступно';
        $('walletCash').textContent = points(M.available(engine, user.uid, current?.item.id, at));
        $('walletHeld').textContent = points(entries.reduce((sum, { reserve }) => sum + reserve.cash, 0));
        const orderCount = entries.reduce((sum, entry) => sum + entry.orders.length, 0);
        $('walletOrderCount').textContent = fmt.format(orderCount);
        $('walletOrdersLink').dataset.global = String(!current || orderCount !== current.orders.length);
        const version = JSON.stringify([selectedId, busy, connected, [current, ...active, ...finished].filter(Boolean).map(({ item, phase, pos, reserve, orders, sales }) =>
            [item.id, phase, pos, reserve, orders, sales])]);
        if (walletVersion === version) return;
        walletVersion = version;
        const focused = wallet.contains(document.activeElement) ? document.activeElement.dataset : null;
        $('walletTradeCount').parentElement.hidden = !current;
        $('walletCurrentEvent').hidden = !current;
        $('walletOtherTitle').textContent = current ? 'Другие прогнозы' : 'Мои прогнозы';
        $('walletNoEvents').hidden = !!current || active.length > 0;
        const holdings = current ? walletHoldings(current) : [];
        $('walletEventTitle').textContent = current?.item.question || '';
        $('walletBalances').replaceChildren(...holdings);
        $('walletEmpty').hidden = holdings.length > 0 || !['open', 'lock'].includes(current?.phase);
        $('walletOutcome').textContent = current ? settlementText(current.phase, M.settlement(current.item, user.uid)) : '';
        $('walletEventOrders').replaceChildren(...(current ? walletOrderButtons(current) : []));
        $('walletOtherEvents').hidden = !active.length;
        $('walletOtherList').replaceChildren(...active.map(walletGroup));
        $('walletFinished').hidden = !finished.length;
        $('walletFinishedList').replaceChildren(...finished.map(walletGroup));
        if (focused?.market || focused?.walletEvent) {
            const next = [...wallet.querySelectorAll('button:not(:disabled)')].find(({ dataset }) =>
                dataset.market === focused.market && dataset.walletEvent === focused.walletEvent
                && dataset.sell === focused.sell && dataset.walletOrder === focused.walletOrder);
            (next || walletToggle).focus({ preventScroll: true });
        }
    }

    function isOpenOrder(order, phase) {
        return phase === 'open' && order.filled < order.qty && order.cancelledAt === null;
    }

    function orderReceipt(m, order, phase) {
        if (phase === 'void') {
            return { title: phaseLabel(m, phase), text: settlementText(m, phase, M.position(m, user.uid)) };
        }
        const left = order.qty - order.filled, open = isOpenOrder(order, phase), buy = order.action === 'buy';
        const title = open ? 'Заявка выставлена' : !left ? 'Сделка принята'
            : order.cancelledAt !== null ? 'Заявка снята' : 'Торги закрыты';
        const outcome = ' «' + m.answers[order.side] + '»';
        const parts = [];
        if (order.filled) parts.push((buy ? 'Покупка' : 'Продажа') + ' · ' + shares(order.filled) + outcome + ' за ' + points(order.cash));
        if (open) parts.push('В открытой заявке ' + shares(left) + (order.filled ? '' : outcome) + ' по ' + points(order.limit));
        else if (left) parts.push('Резерв снят · ' + (buy ? points(left * order.limit) : shares(left)));
        const summary = !open ? '' : buy ? 'Покупка · в резерве ' + points(left * order.limit)
            : 'В резерве ' + shares(left) + '. При продаже от ' + points(left * order.limit);
        return { title, text: parts.join(' · '), summary, includesOutcome: open || order.filled > 0 };
    }

    function setReviewSummary(text = '', receipt = false) {
        const label = $('reviewSummary');
        if (label.textContent !== text) label.textContent = text;
        // Change the label itself. WebKit can leave it at zero size until the next
        // layout if the rule depends on both an ancestor and a newly inserted text node.
        label.toggleAttribute('data-reserve', receipt && !!text);
        label.toggleAttribute('hidden', !text);
    }

    function renderReceipt(m, phase) {
        if (review.open && review.hasAttribute('data-sending')) {
            const status = connected ? 'Ждём ответа сервера…' : 'Связь прервалась. Ждём подключения, чтобы узнать результат.';
            if ($('reviewStatus').textContent !== status) $('reviewStatus').textContent = status;
            return;
        }
        if (receiptCheck) {
            $('reviewRetry').disabled = receiptCheck.loading || !connected;
            $('reviewRetry').textContent = receiptCheck.loading ? 'Сверяем…' : connected ? 'Сверить результат' : 'Нет связи';
            return;
        }
        if (!review.open || !receivedOrder) return;
        const order = m.orderHistory.get(receivedOrder);
        if (!order) return;
        const { title, text, summary = '', includesOutcome } = orderReceipt(m, order, phase);
        $('reviewOrder').hidden = !!includesOutcome;
        if ($('reviewTitle').textContent !== title) $('reviewTitle').textContent = title;
        if ($('reviewStatus').textContent !== withUnits(text)) $('reviewStatus').textContent = withUnits(text);
        setReviewSummary(withUnits(summary), true);
        if ($('feedback').textContent !== text) notice(text);
        $('reviewOrders').hidden = order.mode !== 'limit';
    }

    function orderRow(m, order, phase) {
        const left = order.qty - order.filled, stopped = order.cancelledAt !== null;
        const open = isOpenOrder(order, phase), buy = order.action === 'buy';
        const row = node('div', undefined, 'forecast-row'), info = node('div');
        row.dataset.order = order.id; row.tabIndex = -1;
        const status = !left ? 'Исполнена' : stopped ? 'Снята' : !open ? 'Торги закрыты' : order.filled ? 'Частично исполнена' : 'Открыта';
        const limit = order.mode === 'limit' ? ' по ' + points(order.limit) : ' · сразу';
        info.append(node('small', stampFmt.format(order.at) + ' мск · ' + status, 'forecast-order-state'),
            node('b', (buy ? 'Покупка' : 'Продажа') + ' · ' + m.answers[order.side]),
            node('small', 'Запрошено ' + shares(order.qty) + limit));
        if (order.filled) {
            const label = phase === 'void' ? 'До отмены' : 'Исполнено';
            info.append(node('small', label + ' · ' + shares(order.filled) + ' за ' + points(order.cash)
                + ' · средняя цена ' + points(order.cash / order.filled)));
        }
        if (left) {
            const reserved = buy ? points(left * order.limit) : shares(left);
            info.append(node('small', open ? 'В ожидании ' + shares(left) + ' · в резерве ' + reserved
                : 'Резерв снят · ' + reserved));
        }
        row.append(info);
        if (open) {
            const cancel = node('button', 'Снять заявку', 'forecast-secondary');
            cancel.type = 'button'; cancel.disabled = busy || !connected;
            cancel.dataset.orderId = order.id;
            const actions = node('div', undefined, 'order-actions');
            actions.append(cancel);
            row.append(actions);
        }
        return row;
    }

    function renderOrders(m, phase) {
        const panel = $('orderHistoryPanel'), openList = $('myOrders');
        const all = phase !== 'open' || $('allOrders').getAttribute('aria-pressed') === 'true';
        $('openOrders').hidden = phase !== 'open';
        $('openOrders').setAttribute('aria-pressed', String(!all));
        $('allOrders').setAttribute('aria-pressed', String(all));
        $('allOrders').hidden = phase !== 'open';
        openList.hidden = all;
        panel.hidden = !all;
        const allEntries = [...m.orderHistory.values()].filter(order => order.actor === user.uid).reverse();
        const entries = all ? allEntries : allEntries.filter(order => isOpenOrder(order, phase));
        const list = all ? $('orderHistory') : openList;
        const focused = document.activeElement, orderId = focused.closest('[data-order]')?.dataset.order;
        const rows = (all ? entries.slice(0, orderLimit) : entries).map(order => orderRow(m, order, phase));
        list.replaceChildren(...(rows.length ? rows : [node('p', all ? 'В этом прогнозе у тебя ещё нет заявок.'
            : 'У тебя нет заявок в ожидании сделки.', 'forecast-footnote')]));
        $('moreOrders').hidden = !all || entries.length <= orderLimit;
        if (orderId && !busy && !focused.isConnected) {
            const row = rows.find(element => element.dataset.order === orderId);
            const button = focused.matches('button') && row?.querySelector('[data-order-id]:not(:disabled)');
            (button || row || $('orderListTitle')).focus({ preventScroll: true });
        }
    }

    function openOrderHistory(id) {
        const m = market(), phase = M.status(m, now());
        const all = phase !== 'open' || Boolean(id && !m.orders.some(order => order.id === id && order.actor === user.uid));
        $('allOrders').setAttribute('aria-pressed', String(all));
        if (all) {
            const entries = [...m.orderHistory.values()].filter(order => order.actor === user.uid).reverse();
            orderLimit = Math.max(orderLimit, entries.findIndex(order => order.id === id) + 1);
        }
        renderOrders(m, phase);
        const list = all ? $('orderHistory') : $('myOrders');
        const row = [...list.children].find(element => element.dataset.order === id) || $('orderListTitle');
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'start' });
    }

    function renderHeading(m, showFeed = false, inMarket = false) {
        const intro = $('forecastIntro');
        const before = inMarket ? $('marketOutcomes') : $('eventResult');
        if (intro.parentElement !== before.parentElement) before.before(intro);
        $('lessonQuestion').textContent = m?.question || (showFeed ? 'События' : 'Прогнозы класса');
        $('lessonQuestion').toggleAttribute('data-long', (m?.question.length || 0) > 70);
        $('lessonDate').textContent = m ? (m.date === renderedToday ? 'Сегодня' : date(m.date)) : '';
        $('lessonDate').hidden = !m;
        $('eventCriteria').textContent = m?.criteria || '';
        $('eventCriteria').hidden = !m?.criteria || $('criteriaToggle').getAttribute('aria-expanded') !== 'true';
        $('criteriaToggle').hidden = !m?.criteria;
        $('shareForecast').hidden = !m;
    }

    function resetShare() {
        clearTimeout(shareTimer);
        shareOrigin = null;
        $('shareForecast').removeAttribute('data-copied');
        $('shareForecastLabel').textContent = 'Поделиться';
        $('shareForecastStatus').textContent = '';
        if ($('shareForecastDialog').open) $('shareForecastDialog').close();
        $('shareForecastUrl').value = '';
    }

    $('shareForecast').addEventListener('click', async () => {
        const m = market();
        if (!m) return;
        const base = location.protocol === 'file:' ? 'https://almanion.github.io/' : location.href;
        const url = ledger.eventUrl(base, m.id).href;
        try {
            await navigator.clipboard.writeText(url);
            if (m !== market()) return;
            clearTimeout(shareTimer);
            $('shareForecastLabel').textContent = 'Скопировано';
            $('shareForecast').setAttribute('data-copied', '');
            $('shareForecastStatus').textContent = 'Ссылка на прогноз скопирована.';
            shareTimer = setTimeout(resetShare, 2400);
        } catch {
            if (m !== market()) return;
            resetShare();
            const input = $('shareForecastUrl');
            input.value = url;
            shareOrigin = m;
            $('shareForecastDialog').showModal();
            input.focus();
            input.select();
        }
    });
    $('shareForecastDialog').addEventListener('close', () => {
        if ($('shareForecastDialog').open) return;
        if (shareOrigin && shareOrigin === market()) $('shareForecast').focus({ preventScroll: true });
        shareOrigin = null;
    });

    function followDestination(m) {
        if (!pendingDestination) return;
        pendingDestination = false;
        const { hash, searchParams } = new URL(location.href);
        const order = searchParams.get('order');
        const anchor = $(hash === '#tradeTicket' ? 'marketOutcomes' : hash.slice(1));
        const orderLink = hash === '#orderListTitle' && Boolean(order);
        const resultLink = hash === '#eventResult';
        if (!anchor || anchor.closest('[hidden]')) return;
        requestAnimationFrame(() => {
            if (market() !== m || location.hash !== hash || anchor.closest('[hidden]')) return;
            if (orderLink) openOrderHistory(order);
            else if (resultLink) {
                const calculation = $('eventCalculation');
                if (!calculation.hidden) calculation.open = true;
                anchor.focus({ preventScroll: true });
                anchor.scrollIntoView({ block: 'start' });
            } else if ($('roundBody').contains(anchor)) {
                scrollToSection(anchor);
                updateJumps();
            }
        });
    }

    // An empty selection denotes the feed. Keep it stable as the live journal changes.
    function initialSelection(markets, at) {
        const params = new URLSearchParams(location.search);
        if (params.get('event')) return params.get('event');
        if (params.get('view') === 'events' || !markets.length || history.state?.forecastSelection === '') return '';
        const open = markets.filter(item => M.status(item, at) === 'open');
        if (open.length === 1) return open[0].id;
        return markets.length === 1 ? markets[0].id : '';
    }

    let feedRefreshAt = Infinity;
    function paint(introduce = false) {
        if (!ready || !user) return;
        ranking.update(engine, user);
        $('rankOpen').hidden = false;
        $('accessGate').hidden = true; $('gameSurface').hidden = false; $('connectionNotice').hidden = connected;
        const at = now(), markets = ledger.orderedMarkets(engine, at);
        updateCreator(markets);
        const requested = new URLSearchParams(location.search).get('event');
        if (!markets.length || selectedId === null || (selectedId && !engine.markets.has(selectedId))) {
            selectedId = markets.length ? initialSelection(markets, at) : null;
        }
        const m = market();
        const showFeed = selectedId === '' && markets.length > 0;
        $('forecastShell').dataset.view = showFeed ? 'events' : m ? 'market' : 'empty';
        $('openFeed').hidden = showFeed || !markets.length;
        const enteringFeed = showFeed && $('eventFeed').hidden;
        tradeDrafts.prune(engine.markets);
        tradeDrafts.render(m, busy, connected);
        feed.update(markets, at, user.uid, m, showFeed);
        feedRefreshAt = showFeed ? at + 60000 : Infinity;
        renderedToday = M.dayKey(at);
        nextClose = Infinity;
        for (const item of markets) {
            if (item.phase === 'open' && item.endAt > at) nextClose = Math.min(nextClose, item.endAt);
        }
        eventPicker.disabled = busy;
        eventPicker.hidden = showFeed || !markets.length;
        if (eventDialog.open) {
            if (busy || eventPicker.hidden) eventDialog.close();
            else renderEventList(markets, at);
        }
        if (overview.open && !m) resetOverview();
        const phase = m ? M.status(m, at) : '';
        renderHeading(m, showFeed, phase === 'open');
        $('emptyRound').hidden = !!m || showFeed; $('roundBody').hidden = !m; jumpBar.hidden = !m;
        $('emptyRound').textContent = requested === null ? 'Открытых и завершённых прогнозов пока нет.'
            : markets.length ? 'Прогноз по этой ссылке не найден. Выбери другой в разделе «События».' : 'Прогноз по этой ссылке не найден.';
        const walletWasHidden = wallet.hidden;
        wallet.hidden = !m && !showFeed;
        if (wallet.hidden) wallet.open = false;
        else if (walletWasHidden) applyWalletHash();
        if (!wallet.hidden) renderWallet(markets, at);
        desk.update();
        if (wallet.hidden !== walletWasHidden) updateWalletSize();
        guide.setMarket(m, m ? phase : showFeed ? 'feed' : 'empty', requested === null || introduce);
        $('roundState').textContent = phaseLabel(m, phase); $('roundState').dataset.state = phase;
        $('marketDeadline').hidden = !m || phase !== 'open';
        if (phase === 'open') {
            $('marketDeadline').dateTime = new Date(m.endAt).toISOString();
            $('marketDeadline').textContent = m.endAt === m.eventEnd && m.endAt === M.endOfDay(m.date)
                ? 'до полуночи мск' : 'до ' + ledger.cutoff(m.endAt, m.date);
        }
        if (user.uid === M.OWNER) $('forecastAdminLink').href = 'admin.html' + (m ? '?event=' + encodeURIComponent(m.id) : '') + '#forecasts';
        $('eventResult').hidden = !m || phase === 'open';
        $('ticketConnection').hidden = connected || phase !== 'open';
        $('ticketPosition').hidden = phase !== 'open';
        if (!m) {
            chart.reset(); pendingDestination = false;
            if (enteringFeed) feed.restore(history.state?.forecastFeed);
            return;
        }
        $('roundSummary').textContent = phase === 'open' ? '' : phase === 'lock' ? 'Торги закрыты. Ждём итог события.' : phaseLabel(m, phase) + '.';
        renderOutcomes(m, phase);
        const activity = window.ForecastAnalytics.activity(m);
        const sample = $('marketActivity');
        if (sample.dataset.market !== m.id) { sample.open = false; sample.dataset.market = m.id; }
        sample.hidden = !!m.resolution;
        sample.toggleAttribute('data-small', !!activity.label);
        $('activityLabel').textContent = activity.label || 'Активность';
        const playerForms = { one:'игрок', few:'игрока', many:'игроков' };
        $('activityNumbers').textContent = activity.participants + ' ' + playerForms[plurals.select(activity.participants)] + ' · ' + shares(activity.qty);
        $('activityHelp').textContent = !activity.qty ? 'Сделок пока нет. Проценты отражают стартовые цены и заявки.' :
            (activity.label ? 'Отдельная сделка может сильно изменить оценку. ' : '')
            + 'Отмечаем прогнозы, где торговали меньше трёх игроков или продано меньше десяти долей. Площадка не считается игроком.';
        chart.update(m, connected, user.uid);
        const trades = M.participantTrades(m, user.uid);
        if (phase !== 'open') renderResult(m, phase, trades);
        renderTicket(); renderBook(m, phase); renderMarketTape(m); renderOrders(m, phase); renderHistory(m, trades);
        if (overview.open) updateOverview(m);
        renderReceipt(m, phase);
        if (reviewedOrder && !sameReview()) invalidateReview();
        updateJumps();
        if (firstPaint) {
            firstPaint = false; $('marketOutcomes').classList.add('forecast-enter');
        }
        followDestination(m);
    }

    async function send(command) {
        if (busy || !ready || !user || !connected) return;
        const creating = command.kind === 'open' && canCreate && command === proposal;
        if (!creating && !['order', 'cancel'].includes(command.kind)) return;
        const actor = user.uid, session = epoch;
        busy = true; pendingSnapshot = null;
        const feedback = $(creating ? 'adminFeedback' : command.kind === 'cancel' ? 'orderFeedback' : 'feedback');
        const report = text => { if (creating ? canCreate : selectedId === command.day) feedback.textContent = text; };
        feedback.textContent = ''; paint();
        try {
            const { id, snapshot } = await ledger.append({ database: api.database, actor, command, now, canCreate: creating,
                active: () => session === epoch && connected && (!creating || canCreate) });
            if (session !== epoch) return;
            // The append-only feed can advance while the read confirming our write is in flight.
            const latest = pendingSnapshot?.numChildren() > snapshot.numChildren() ? pendingSnapshot : snapshot;
            pendingSnapshot = null; busy = false;
            if (!syncSnapshot(latest)) return;
            const result = engine.receipts.get(id);
            if (!result || result.error) throw Error(M.errors[result?.error] || 'Не удалось подтвердить действие.');
            if (creating) {
                creatorDialog.close();
                composer.resetForm();
                editProposal();
                openFromFeed(id);
                return id;
            }
            if (command.kind === 'cancel') report('Заявка снята.');
            else {
                const m = engine.markets.get(command.day);
                report(orderReceipt(m, m.orderHistory.get(id), M.status(m, now())).text);
                return id;
            }
        } catch (err) {
            if (session !== epoch) return;
            if (err.receiptId && command.kind === 'order' && review.open && selectedId === command.day) {
                receiptCheck = { id:err.receiptId, unverified:!!err.unverified, loading:false };
            }
            report(err.message || 'Не удалось подтвердить действие.');
        }
        finally {
            if (session === epoch) {
                busy = false;
                if (pendingSnapshot) { const snapshot = pendingSnapshot; pendingSnapshot = null; syncSnapshot(snapshot); }
                else paint();
            }
        }
    }

    function openFromFeed(id) {
        if (!ready || busy || !engine.markets.has(id)) return;
        selectMarket(id);
        $('lessonQuestion').focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    // On file: some browsers require a new document when the query changes.
    // Pass this one navigation through the tab, never through the shared URL.
    const fileNavigation = 'almanion:forecast:navigation:' + location.pathname;
    if (location.protocol === 'file:') {
        try {
            const pending = JSON.parse(sessionStorage.getItem(fileNavigation));
            sessionStorage.removeItem(fileNavigation);
            if (pending?.url === location.href) history.replaceState(pending.state, '');
        } catch { /* The list is still available with the default filters. */ }
    }

    function pushSelection(key) {
        const url = new URL(location.href);
        const fromFeed = selectedId === '' && !!key;
        // The default page can switch between list and market as events open or close.
        // Back must restore the view the visitor actually came from.
        if (fromFeed) {
            history.scrollRestoration = 'manual';
            history.replaceState({ ...history.state, forecastSelection: '', forecastFeed: feed.capture(key) }, '');
        } else if (!url.searchParams.has('event') && !url.searchParams.has('view')) {
            history.replaceState({ ...history.state, forecastSelection: selectedId }, '');
        }
        const state = { ...history.state, forecastSelection: key, forecastParent: fromFeed && !url.hash };
        url.searchParams.delete('view');
        url.searchParams.delete('event');
        if (key) url.searchParams.set('event', key);
        else url.searchParams.set('view', 'events');
        url.searchParams.delete('order');
        url.hash = '';
        try {
            history.pushState(state, '', url);
        } catch (error) {
            if (url.protocol !== 'file:') throw error;
            try {
                sessionStorage.setItem(fileNavigation, JSON.stringify({ url: url.href, state: { ...state, forecastParent: false } }));
            } catch { /* Storage can be disabled for local files. */ }
            location.assign(url.href);
        }
    }

    function selectMarket(key, record = true) {
        if (record && key && !engine.markets.has(key)) return;
        resetOverview();
        desk.reset();
        const fromFeed = record && selectedId === '' && !!key;
        if (record) pushSelection(key);
        selectedId = key; historyLimit = 12;
        tapeLimit = initialTapeLimit;
        $('eventCalculation').open = false;
        resetShare();
        if (review.open) review.close();
        closeTradeSheet(false);
        resetDraft(); expandBook(false); toggleCriteria(false);
        orderLimit = 12; $('allOrders').setAttribute('aria-pressed', 'false');
        $('orderFeedback').textContent = ''; notice(''); paint(fromFeed);
    }
    for (const link of document.querySelectorAll('[data-return-feed]')) link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        if (!ready || busy) return;
        wallet.open = false;
        if (history.state?.forecastParent && history.length > 1) {
            history.back();
            return;
        }
        selectMarket('');
        if (!history.state?.forecastFeed) {
            $('lessonQuestion').focus({ preventScroll: true });
            window.scrollTo({ top: 0, behavior: 'instant' });
        }
    });
    window.addEventListener('popstate', event => {
        if (!ready) return;
        const { hash, searchParams } = new URL(location.href);
        const at = now();
        const key = event.state?.forecastSelection ?? initialSelection(ledger.orderedMarkets(engine, at), at);
        pendingDestination = true;
        if (key !== selectedId) {
            wallet.open = false;
            selectMarket(key, false);
            applyWalletHash();
            if (key && !hash) window.scrollTo({ top: 0, behavior: 'instant' });
        } else if (hash === '#eventResult' || (hash === '#orderListTitle' && searchParams.has('order')) ||
            sectionJumps.some(link => link.hash === hash)) followDestination(market());
        else pendingDestination = false;
    });
    function selectedOutcome() {
        return $('outcomeList').querySelector('[aria-current="true"]') || $('marketOutcomes');
    }

    function closeTradeSheet(restore = true) {
        if (!sheet.contains(tradeTicket)) return;
        const { trigger, top } = sheetOrigin;
        sheetOrigin = null;
        if (sheet.open) sheet.close();
        $('ticketPosition').append(tradeTicket);
        if (restore) {
            const price = bookLevel(trigger?.dataset);
            const fallback = trigger?.dataset.bookPrice && !book.hidden ? $('bookSide') : selectedOutcome();
            const original = trigger?.isConnected ? trigger : price;
            const target = original?.getClientRects().length ? original : fallback;
            target.focus({ preventScroll: true });
            window.scrollTo({ top, behavior: 'instant' });
        }
        updateJumps();
    }

    $('closeTradeSheet').addEventListener('click', () => closeTradeSheet());
    sheet.addEventListener('cancel', event => {
        event.preventDefault();
        if (!busy) closeTradeSheet();
    });
    $('changeOutcome').addEventListener('click', () => {
        closeTradeSheet(false);
        selectedOutcome().focus({ preventScroll: true });
        selectedOutcome().scrollIntoView({ block: 'nearest' });
    });
    phone.addEventListener('change', () => {
        if (!phone.matches && sheet.open) {
            closeTradeSheet(false);
            if (!review.open) $('ticketTitle').focus({ preventScroll: true });
        }
        if (ready && market()) renderOutcomes(market(), M.status(market(), now()));
        renderTicket();
    });

    function openTradeSheet(trigger) {
        if (sheet.open) return;
        sheetOrigin = { trigger, top: window.scrollY };
        sheet.append(tradeTicket);
        sheet.showModal();
        sheet.scrollTop = 0;
        updateTradeViewport();
    }

    $('discardTrade').addEventListener('click', () => {
        if (busy || !market()) return;
        tradeDrafts.forget(selectedId);
        renderOutcomes(market(), M.status(market(), now()));
        selectedOutcome().focus({ preventScroll: true });
    });
    $('resumeTrade').addEventListener('click', () => {
        if (!ready || busy || !connected) return;
        const draft = tradeDrafts.take(market());
        if (!draft) return;
        const fields = tradeForm.elements;
        tradeForm.reset();
        fields.action.value = draft.action;
        fields.side.value = draft.side;
        fields.execution.value = draft.mode;
        if (draft.mode === 'limit') $('limitPrice').value = draft.price;
        if (draft.action === 'buy') $('buyUnit').value = draft.unit;
        $(draft.unit === 'points' ? 'budget' : 'quantity').value = draft.size;
        buyQuantity = draft.action === 'buy' ? $('quantity').value : $('quantity').defaultValue;
        tradeSide(draft.side, $('resumeTrade'));
    });

    function tradeSide(side, trigger, { action, price, qty, limit = false } = {}) {
        const m = market(), phase = m && M.status(m, now());
        if (!m?.sides.includes(side) || phase !== 'open' || busy) return;
        choseOutcome = true;
        if (overview.open) {
            closeOverview();
            trigger = $('openOverview');
        }
        const fields = tradeForm.elements;
        const changed = fields.side.value !== side || (action && fields.action.value !== action);
        if (changed || action) {
            fields.action.value = action || 'buy';
            fields.side.value = side;
            fields.execution.value = price !== undefined || limit ? 'limit' : 'market';
            $('quantity').value = fields.action.value === 'sell' ? String(qty || 1) : buyQuantity;
            if (limit && price === undefined) suggestPrice();
        }
        if (price !== undefined) {
            $('limitPrice').value = priceInput(price);
            if (action === 'buy') $('buyUnit').value = 'shares';
            $('quantity').value = '';
        }
        if ($('bookSide').value !== side) {
            $('bookSide').value = side;
            expandBook(false);
        }
        chart.followOutcome(side);
        notice(''); renderOutcomes(m, phase); renderTicket(); renderBook(m, phase);
        if (phone.matches) openTradeSheet(trigger);
        else tradeTicket.scrollIntoView({ block: 'nearest' });
        $('ticketTitle').focus({ preventScroll: true });
    }
    $('outcomeList').addEventListener('click', event => {
        const button = event.target.closest('button[data-outcome]');
        if (button) tradeSide(button.dataset.outcome, button);
    });
    book.addEventListener('click', event => {
        const control = event.target.closest('[data-book-price]');
        if (control) tradeSide($('bookSide').value, control,
            { action: control.dataset.bookAction, price: Number(control.dataset.bookPrice) });
    });
    $('bookTrade').addEventListener('click', event => tradeSide($('bookSide').value, event.currentTarget));
    $('chartTrade').addEventListener('click', event => {
        if ($('chartDialog').open) $('chartExpand').click();
        tradeSide($('marketChart').dataset.side, event.currentTarget);
    });
    function toggleCriteria(expanded) {
        $('criteriaToggle').setAttribute('aria-expanded', String(expanded));
        $('eventCriteria').hidden = !expanded;
    }
    $('criteriaToggle').addEventListener('click', () => toggleCriteria($('eventCriteria').hidden));
    $('bookSide').addEventListener('change', () => {
        expandBook(false); renderBook(market(), M.status(market(), now()));
    });
    moreBookLevels.addEventListener('click', () => expandBook(!book.hasAttribute('data-expanded')));
    tradeForm.addEventListener('input', e => {
        if (!['budget','quantity','limitPrice'].includes(e.target.id)) return;
        if (e.target.id === 'quantity' && tradeForm.elements.action.value === 'buy') buyQuantity = e.target.value;
        tradeDrafts.capture(market(), true);
        notice(''); renderTicket();
    });
    tradeForm.addEventListener('change', e => {
        const { action } = tradeForm.elements;
        if (e.target.id === 'buyUnit') {
            if (ticket && $('buyUnit').value === 'shares') $('quantity').value = buyQuantity = String(ticket.qty);
            else if (ticket) {
                const plan = M.preview(engine, ticket, now());
                if (!plan.error) {
                    const cost = ticket.mode === 'limit' ? ticket.qty * ticket.limit : plan.cash;
                    $('budget').value = priceInput(Math.min(cost, M.available(engine, user.uid, selectedId, now())));
                }
            }
        } else if (['action', 'execution'].includes(e.target.name)) {
            if (e.target.name === 'action') $('quantity').value = action.value === 'sell' ? '1' : buyQuantity;
            if (execution.value === 'limit') suggestPrice();
        } else return;
        if (e.target.name !== 'action') tradeDrafts.capture(market());
        notice(''); renderTicket();
    });
    function setSize(value) {
        const buy = tradeForm.elements.action.value === 'buy';
        if (buy && $('buyUnit').value === 'points') $('budget').value = String(value / 100).replace('.', ',');
        else {
            $('quantity').value = String(value);
            if (buy) buyQuantity = $('quantity').value;
        }
        tradeDrafts.capture(market(), true);
        notice(''); renderTicket();
    }
    for (const [id, delta] of [['fewerShares', -1], ['moreShares', 1]]) {
        $(id).addEventListener('click', () => {
            const field = $('quantity');
            if (field.disabled) return;
            if (delta > 0) field.stepUp();
            else field.stepDown();
            setSize(field.value);
        });
    }
    $('sizePresets').addEventListener('click', e => {
        const button = e.target.closest('button');
        if (button && !button.disabled) setSize(Number(button.dataset.value));
    });
    $('useCapacity').addEventListener('click', () => setSize(Number($('sizePresets').lastElementChild.dataset.value)));
    $('useLimit').addEventListener('click', () => {
        execution.value = 'limit'; suggestPrice(); tradeDrafts.capture(market());
        notice(''); renderTicket(); $('limitPrice').focus(); $('limitPrice').select();
    });
    $('buyInstead').addEventListener('click', () => {
        tradeForm.elements.action.value = 'buy'; $('quantity').value = buyQuantity;
        if (execution.value === 'limit') suggestPrice();
        notice(''); renderTicket(); tradeForm.querySelector('[name="action"]:checked').focus();
    });
    $('showOrders').addEventListener('click', event => {
        event.preventDefault(); closeTradeSheet(false); openOrderHistory();
    });
    wallet.addEventListener('click', event => {
        const button = event.target.closest('button[data-market], button[data-wallet-event]');
        if (!button || button.disabled || busy) return;
        const { market: eventId, sell, walletOrder, walletEvent } = button.dataset;
        visitWalletEvent(eventId || walletEvent, sell, walletOrder);
    });
    function visitWalletEvent(id, sell, walletOrder) {
        if (!ready || busy || !engine.markets.has(id)) return;
        wallet.open = false;
        const changed = id !== selectedId;
        if (changed) selectMarket(id);
        if (sell) {
            const m = market();
            if (!m || !connected || M.status(m, now()) !== 'open') return;
            const quote = M.instantSale(engine, m, user.uid, sell, now());
            if (quote.error === 'own') openOrderHistory(M.ranked(m, 'bid', sell)[0]?.id);
            else tradeSide(sell, changed ? null : walletToggle, { action: 'sell', qty: quote.qty, limit: !quote.qty });
        }
        else if (walletOrder) openOrderHistory(walletOrder);
        else {
            $('marketOutcomes').focus({ preventScroll: true });
            window.scrollTo({ top: 0, behavior: 'instant' });
        }
    }
    function sameReview() {
        return connected && ticket && reviewedOrder && JSON.stringify(ticket) === JSON.stringify(reviewedOrder.command)
            && reviewedOrder.quote === $('quotePreview').textContent && reviewedOrder.impact === desk.signature($('tradeImpact'));
    }

    function clearReviewEstimate() {
        setReviewSummary();
        $('reviewQuote').replaceChildren();
        $('reviewImpact').hidden = true;
        review.querySelector('.forecast-review-body').scrollTop = 0;
    }

    function invalidateReview() {
        reviewedOrder = null;
        clearReviewEstimate();
        $('reviewTitle').textContent = 'Нужен новый расчёт';
        $('reviewConfirm').hidden = true;
        $('reviewBack').textContent = 'К расчёту';
        $('reviewStatus').textContent = !connected ? 'Связь потеряна. Вернись к форме после подключения.'
            : 'Условия изменились. Вернись к расчёту и проверь его ещё раз.';
        $('reviewBack').focus({ preventScroll: true });
    }

    tradeForm.addEventListener('submit', event => {
        event.preventDefault();
        renderTicket();
        if (!ticket || busy || !connected || review.open) return;
        reviewedOrder = { command: { ...ticket }, quote: $('quotePreview').textContent, impact: desk.signature($('tradeImpact')) };
        desk.impact($('reviewImpact'), market(), user.uid, ticket, M.preview(engine, ticket, now()), $('tradeImpact'));
        review.querySelector('.forecast-review-body').scrollTop = 0;
        receivedOrder = ''; receiptCheck = null;
        review.removeAttribute('data-sending');
        $('reviewRetry').hidden = true;
        $('reviewTitle').textContent = 'Проверка сделки';
        setReviewSummary($('submitSummary').textContent);
        $('reviewEvent').textContent = market().question;
        const action = ticket.action === 'buy' ? 'Покупка' : 'Продажа';
        $('reviewOrder').hidden = false;
        $('reviewOrder').textContent = action + ' · ' + withUnits(shares(ticket.qty)) + ' «' + market().answers[ticket.side] + '»';
        $('reviewQuote').replaceChildren(...Array.from($('quotePreview').children, row => row.cloneNode(true)));
        if (ticket.mode === 'limit') $('reviewQuote').prepend(quoteRow(ticket.action === 'buy' ? 'Максимальная цена за долю' : 'Минимальная цена за долю', points(ticket.limit)));
        $('reviewStatus').textContent = '';
        $('reviewBack').textContent = 'Изменить';
        $('reviewBack').disabled = false;
        $('reviewOrders').hidden = true;
        $('reviewConfirm').textContent = ticket.mode === 'limit' ? 'Подтвердить заявку' : ticket.action === 'buy' ? 'Подтвердить покупку' : 'Подтвердить продажу';
        $('reviewConfirm').hidden = false;
        $('reviewConfirm').disabled = false;
        review.showModal();
        $('reviewTitle').focus();
    });
    $('reviewBack').addEventListener('click', () => review.close());
    review.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    review.addEventListener('close', () => {
        if (review.open) return;
        setReviewSummary();
        reviewedOrder = null;
        if (receivedOrder || receiptCheck) closeTradeSheet();
        receivedOrder = ''; receiptCheck = null;
        $('reviewRetry').hidden = true;
    });
    $('reviewConfirm').addEventListener('click', async () => {
        if (!reviewedOrder || busy) return;
        renderTicket();
        if (!sameReview()) { invalidateReview(); return; }
        const command = reviewedOrder.command, session = epoch;
        reviewedOrder = null;
        $('reviewConfirm').disabled = true;
        $('reviewConfirm').textContent = 'Ждём ответа…';
        $('reviewBack').disabled = true;
        review.setAttribute('data-sending','');
        clearReviewEstimate();
        $('reviewTitle').textContent = 'Отправляем заявку';
        // Even a lost acknowledgement must not offer to repeat a submitted order.
        tradeDrafts.forget(command.day);
        const id = await send(command);
        if (session !== epoch || selectedId !== command.day || !review.open) return;
        review.removeAttribute('data-sending');
        $('reviewConfirm').hidden = true;
        $('reviewBack').disabled = false;
        review.querySelector('.forecast-review-body').scrollTop = 0;
        $('reviewBack').textContent = id ? 'Готово' : 'К расчёту';
        if (id) {
            receivedOrder = id;
            renderReceipt(market(), M.status(market(), now()));
        } else if (receiptCheck) {
            $('reviewTitle').textContent = receiptCheck.unverified ? 'Статус заявки неизвестен' : 'Заявка отправлена';
            $('reviewStatus').textContent = receiptCheck.unverified
                ? 'Неизвестно, принял ли сервер заявку. Сверь её с журналом перед следующей сделкой.'
                : 'Результат пока не получен. Сверь его с журналом, не отправляя заявку повторно.';
            $('reviewBack').textContent = 'Закрыть';
            $('reviewRetry').hidden = false;
            renderReceipt(market(), M.status(market(), now()));
        } else {
            $('reviewTitle').textContent = 'Сделка не подтверждена';
            $('reviewStatus').textContent = $('feedback').textContent;
        }
        $('reviewTitle').focus();
    });
    $('reviewRetry').addEventListener('click', async () => {
        const check = receiptCheck, day = selectedId, session = epoch;
        const current = () => receiptCheck === check && session === epoch && day === selectedId && review.open;
        if (!check || check.loading || !current() || !connected) return;
        check.loading = true;
        review.querySelector('.forecast-review-body').scrollTop = 0;
        renderReceipt(market(), M.status(market(), now()));
        try {
            const snapshot = await ledger.readConfirmation(api.database, check.id, () => current() && connected);
            if (!current()) return;
            // A newer live journal may already include fills made during the check.
            if (snapshot.numChildren() >= engine.n && !syncSnapshot(snapshot)) return;
            const result = engine.receipts.get(check.id);
            if (!result) throw Error();
            receiptCheck = null;
            $('reviewRetry').hidden = true;
            if (result.error) {
                $('reviewTitle').textContent = 'Заявка отклонена';
                $('reviewStatus').textContent = M.errors[result.error] || 'Вернись к расчёту и проверь условия.';
                $('reviewBack').textContent = 'К расчёту';
                notice($('reviewStatus').textContent);
            } else {
                receivedOrder = check.id;
                $('reviewBack').textContent = 'Готово';
                renderReceipt(market(), M.status(market(), now()));
            }
            $('reviewTitle').focus();
        } catch {
            if (!current()) return;
            check.loading = false;
            $('reviewStatus').textContent = check.unverified
                ? 'Подтверждения пока нет. Повтори сверку позже или проверь историю сделок и заявки.'
                : 'Журнал пока недоступен. Повтори сверку позже или открой «Мои заявки» после подключения.';
            renderReceipt(market(), M.status(market(), now()));
            $('reviewBack').focus();
        }
    });
    $('reviewOrders').addEventListener('click', () => {
        const id = receivedOrder;
        review.close(); closeTradeSheet(false); openOrderHistory(id);
    });
    for (const button of [$('openOrders'), $('allOrders')]) {
        button.addEventListener('click', () => {
            $('allOrders').setAttribute('aria-pressed', String(button === $('allOrders')));
            renderOrders(market(), M.status(market(), now()));
        });
    }
    $('moreOrders').addEventListener('click', () => {
        orderLimit += 24; renderOrders(market(), M.status(market(), now()));
    });
    $('orderListTitle').closest('.forecast-orders').addEventListener('click', async event => {
        const target = event.target.closest('button[data-order-id]')?.dataset.orderId;
        if (!target || busy || !connected) return;
        const day = selectedId;
        await send({ kind: 'cancel', day, target });
        if (document.activeElement === document.body && ready && selectedId === day) $('orderListTitle').focus({ preventScroll: true });
    });
    $('moreTrades').addEventListener('click', () => { historyLimit += 24; renderHistory(market()); });
    if (!api?.database || !api.auth) { gate('Не удалось подключиться', 'Для входа нужен доступ к серверу аккаунтов.', 'retry'); return; }
    api.database.ref('.info/connected').on('value', snap => { connected = snap.val() === true; paint(); });
    api.database.ref('.info/serverTimeOffset').on('value', snap => { offset = Number(snap.val()) || 0; paint(); });
    api.auth.onAuthStateChanged(activate);
    function tick() {
        if (!ready || document.hidden) return;
        const at = now(), m = market();
        if (at >= nextClose || at >= feedRefreshAt || M.dayKey(at) !== renderedToday || (m && M.status(m, at) !== $('roundState').dataset.state)) paint();
        else chart.tick(at);
    }
    clock = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pagehide', () => clearInterval(clock));
    window.addEventListener('pageshow', e => {
        if (!e.persisted) return;
        tick();
        clock = window.setInterval(tick, 1000);
        if (ready) publishNoticeFeed('ready');
    });
}());
