(function () {
    'use strict';

    const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
    const time = options => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', ...options });
    const minutes = time({}), seconds = time({ second: '2-digit' }), dated = time({ day: '2-digit', month: '2-digit' });
    const calendarDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit' });
    const hour = 3600000, day = 24 * hour;
    const rangeSpans = { quarter: hour / 4, hour, day, all: Infinity };
    const tickIntervals = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800].map(s => s * 1000);
    const percent = value => fmt.format(value) + '%';
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

    // Prices are steps. At a timestamp shared by several events the last event wins.
    function pointAt(points, at) {
        let low = 0, high = points.length - 1;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (points[mid].at <= at) low = mid;
            else high = mid - 1;
        }
        return low;
    }

    // Move across distinct timestamps, including the visible window's two boundaries.
    function adjacentTime(points, start, end, at, forward) {
        if (forward ? at >= end : at <= start) return null;
        let low = 0, high = points.length;
        while (low < high) {
            const mid = (low + high) >>> 1;
            if (forward ? points[mid].at <= at : points[mid].at < at) low = mid + 1;
            else high = mid;
        }
        return forward ? Math.min(points[low]?.at ?? end, end) : Math.max(points[low - 1]?.at ?? start, start);
    }

    function timeTicks(start, end, width, fontSize) {
        const duration = end - start;
        const crossDay = window.PhysicsForecast.dayKey(start) !== window.PhysicsForecast.dayKey(end);
        const format = duration >= 2 * day ? calendarDate : duration < 120000 ? seconds : minutes;
        const edgeLabel = at => crossDay && format !== calendarDate ? calendarDate.format(at) + ' ' + format.format(at) : format.format(at);
        const left = edgeLabel(start), right = edgeLabel(end);
        const last = { fraction: 1, label: right, align: 'end' };
        if (left === right) return [last];

        // The axis uses the same monospaced face at every tick. Reserve space for the edge labels first.
        const measure = label => label.length * fontSize * .64;
        const gap = fontSize * 1.1;
        const ticks = [{ fraction: 0, label: left, align: 'start' }];
        const rightLimit = width - measure(right) - gap;
        if (measure(left) > rightLimit) return [last];
        const desired = duration * (measure(format.format(start)) + gap * 2.5) / width;
        const interval = tickIntervals.find(step => step >= desired && (format !== calendarDate || step >= day)) || Math.ceil(desired / day) * day;
        const midnight = Date.parse(window.PhysicsForecast.dayKey(start) + 'T00:00:00+03:00');
        let nextFree = measure(left) + gap;
        for (let at = midnight + (Math.floor((start - midnight) / interval) + 1) * interval; at < end; at += interval) {
            const fraction = (at - start) / duration;
            const label = format.format(at), half = measure(label) / 2, x = width * fraction;
            if (x - half < nextFree || x + half > rightLimit || label === ticks.at(-1).label || label === right) continue;
            ticks.push({ fraction, label, align: 'middle' });
            nextFree = x + half + gap;
        }
        ticks.push(last);
        return ticks;
    }

    function scaleFor(low, high) {
        const step = [5, 10, 20, 25].find(unit => unit * 4 >= high - low + 6) || 25;
        const span = step * 4;
        const center = Math.round(((low + high - span) / 2) / step) * step;
        const bottom = clamp(center, Math.max(0, high - span), Math.min(low, 100 - span));
        return { bottom, top: bottom + span, step };
    }

    const pad = 10;

    // Use the original timestamps. Within a crowded pixel column keep both extrema and its endpoints.
    function stepPath(points, first, last, x, y, start, end, width) {
        let path = 'M' + x(start).toFixed(1) + ' ' + y(points[first].p).toFixed(1);
        function add(i) { path += 'H' + x(points[i].at).toFixed(1) + 'V' + y(points[i].p).toFixed(1); }
        if (last - first <= width * 2) {
            for (let i = first + 1; i <= last; i++) add(i);
        } else {
            for (let i = first + 1; i <= last;) {
                const begin = i, column = Math.floor(x(points[i].at));
                let min = i, max = i;
                do {
                    if (points[i].p < points[min].p) min = i;
                    if (points[i].p > points[max].p) max = i;
                    i++;
                } while (i <= last && Math.floor(x(points[i].at)) === column);
                const indices = [...new Set([begin, min, max, i - 1])].sort((a, b) => a - b);
                for (const index of indices) add(index);
            }
        }
        return path + 'H' + x(end).toFixed(1);
    }

    function tradeVolume(trades, start, end, width, side) {
        const count = end === start ? 1 : clamp(Math.floor(width / 12), 1, 120);
        const bins = Array(count).fill(0);
        const indexAt = at => clamp(Math.floor((at - start) / Math.max(1, end - start) * count), 0, count - 1);
        let low = 0, high = trades.length;
        while (low < high) {
            const mid = (low + high) >>> 1;
            if (trades[mid].at < start) low = mid + 1;
            else high = mid;
        }
        let total = 0;
        for (let i = low; i < trades.length && trades[i].at <= end; i++) {
            if (side && trades[i].side !== side) continue;
            bins[indexAt(trades[i].at)] += trades[i].qty;
            total += trades[i].qty;
        }
        return { bins, total, indexAt };
    }

    // Both the full chart and event cards display the same step function.
    window.ForecastSeries = { pointAt, stepPath };
    window.createPhysicsForecastChart = function (clock) {
        const el = id => document.getElementById(id);
        const card = el('marketChart'), statistics = card.hasAttribute('data-statistics');
        card.innerHTML = `
            <p id="chartDialogQuestion" hidden></p>
            <div class="forecast-section-head forecast-chart-head">
                <div class="forecast-chart-heading"><h2 id="chartTitle">Оценка рынка</h2>
                    <div class="forecast-chart-sides" role="group" aria-label="Исход на графике">
                        <button type="button" data-chart-side="yes" aria-pressed="true">Да</button>
                        <button type="button" data-chart-side="no" aria-pressed="false">Нет</button>
                        ${statistics ? '' : '<button type="button" data-chart-side="all" aria-pressed="false">Все</button>'}
                    </div>
                    <span class="forecast-chart-choice" hidden>
                        <span id="chartSideLabel" aria-hidden="true"></span>
                        <select id="chartSideSelect" aria-label="Исход на графике"></select>
                    </span>
                </div>
                <button type="button" id="chartExpand" aria-label="Развернуть график" title="Развернуть график" aria-haspopup="dialog" aria-expanded="false" aria-controls="chartDialog">
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path class="expand-icon" d="M4 8V4h4m4 0h4v4m0 4v4h-4m-4 0H4v-4"/><path class="collapse-icon" d="M3 7h4V3m6 0v4h4m0 6h-4v4m-6 0v-4H3"/></svg>
                </button>
            </div>
            <div class="forecast-chart-controls">
                <div class="forecast-reading"><strong id="probability">—</strong>${statistics ? '<span id="chartDelta" title="Изменение за выбранный период" hidden></span>' : ''}</div>
                <div class="forecast-ranges" role="group" aria-label="Период графика">
                    <button type="button" data-range="quarter" aria-label="15 минут" aria-pressed="false">15 мин</button>
                    <button type="button" data-range="hour" aria-label="1 час" aria-pressed="false">1 ч</button>
                    <button type="button" data-range="day" aria-pressed="false">День</button>
                    <button type="button" data-range="all" aria-pressed="true">Всё</button>
                </div>
            </div>
            ${statistics ? '' : '<ul id="chartLegend" aria-label="Оценки исходов" hidden></ul>'}
            <div class="forecast-chart-stage">
                ${statistics ? '' : `<div class="market-modes" role="group" aria-label="Показатель графика">
                    <button type="button" data-metric="probability" aria-pressed="true">Вероятность</button>
                    <button type="button" data-metric="price" aria-pressed="false">Цена сделок</button>
                    <button type="button" data-metric="volume" aria-pressed="false">Объём</button>
                </div>`}
                <div class="forecast-plot">
                    <div class="forecast-canvas">
                        <svg id="probChart" viewBox="0 0 560 220" role="img" aria-label="История вероятности" preserveAspectRatio="none">
                            <defs><linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
                            <path class="chart-grid" id="chartGrid"/><path class="chart-grid" id="chartTimeGrid"/>
                            <path id="chartGuide"/>
                            <g id="chartSeries"><path id="chartArea" fill="url(#chartGradient)"/><path id="chartLine"/><path id="chartVolumes"/>${statistics ? '' : '<g id="chartComparison"></g><path id="marketCostLine"/>'}</g>
                            <path id="chartChange" fill="none" stroke="currentColor" opacity="0" stroke-width="4"/>
                            <g id="chartMarker"><circle class="chart-halo" r="7"/><circle class="chart-dot" r="3.6"/></g>
                            <g id="chartInspection" visibility="hidden"><path id="chartHair"/><path id="chartActiveVolume"/>${statistics ? '' : '<g id="chartComparisonDots"></g>'}<circle id="chartDot" class="chart-dot" r="4"/></g>
                        </svg>
                        ${statistics ? '' : '<div id="marketPins"></div><span id="marketEmpty" hidden>По этому исходу ещё не было сделок</span>'}
                    </div>
                    <div class="forecast-scale-column" aria-hidden="true"><div id="chartScale" class="forecast-scale"><span></span><span></span><span></span><span></span><span></span></div><b id="chartPriceTag"></b>${statistics ? '<small>доли</small>' : ''}</div>
                </div>
                <div class="forecast-axis" id="chartAxis" aria-hidden="true"></div>
                <div class="forecast-scrubber">
                    <button type="button" class="forecast-chart-step" id="chartPrev" aria-label="Предыдущая точка графика" title="Предыдущая точка графика" hidden>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 5l-5 5 5 5"/></svg>
                    </button>
                    <input id="chartCursor" type="range" min="0" max="100" value="100" step=".1" aria-label="Посмотреть вероятность на графике по времени">
                    <button type="button" class="forecast-chart-step" id="chartNext" aria-label="Следующая точка графика" title="Следующая точка графика" hidden>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>
                    </button>
                </div>
                <div class="forecast-chart-readout" id="chartStrip">
                    <div class="forecast-chart-clock"><span class="forecast-live" id="chartState"></span><output id="chartReadout" for="chartCursor" aria-live="off"></output></div>
                    <div id="chartTip" class="forecast-tooltip" aria-hidden="true" hidden><b></b><span></span>${statistics ? '<small></small>' : ''}</div>
                    <button type="button" id="chartReturn" aria-label="К текущей цене" hidden>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h12m-5-5 5 5-5 5m6-10v10"/></svg><span class="chart-return-full">К текущей цене</span><span class="chart-return-short" aria-hidden="true">Сейчас</span>
                    </button>
                </div>
                ${statistics ? '' : `<div class="market-summary">
                    <span id="marketChange"></span><span id="marketVolume"></span><span id="marketAverage"></span>
                </div>
                <div id="marketDetails" hidden><div role="status"></div><button type="button" aria-label="Закрыть сведения">×</button></div>`}
            </div>
            <span class="forecast-sr" id="chartAnnouncement" role="status" aria-live="polite" aria-atomic="true"></span>
            ${statistics ? `
                <dl class="forecast-chart-stats" aria-label="За выбранный период">
                    <div><dt>Минимум</dt><dd id="chartLow">—</dd></div><div><dt>Максимум</dt><dd id="chartHigh">—</dd></div><div><dt>Объём, доли</dt><dd id="chartVolume">—</dd></div>
                </dl>` : ''}`;
        const svg = el('probChart'), slider = el('chartCursor'), tip = el('chartTip');
        const dialog = el('chartDialog'), expand = el('chartExpand'), spacer = document.createElement('div');
        const periodButtons = [...card.querySelectorAll('[data-range]')], sides = [...card.querySelectorAll('[data-chart-side]')];
        const returnButton = el('chartReturn'), strip = el('chartStrip');
        const axis = el('chartAxis'), previousPoint = el('chartPrev'), nextPoint = el('chartNext');
        const probability = el('probability'), sideLabel = el('chartSideLabel');
        const legend = el('chartLegend'), comparison = el('chartComparison'), comparisonDots = el('chartComparisonDots');
        const compact = matchMedia('(max-width: 759px), (orientation: landscape) and (max-width: 1024px) and (max-height: 540px)');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const sideSelect = el('chartSideSelect');
        let market = null, online = false, lastSeen = 0, range = 'all', side = 'yes', frame = null, inView = true;
        let pinnedAt = null, pinnedEnd = null, hoverAt = null, pointer = null, previousPrice = null, previousTrades = 0, reveal = true;
        let scheduledReading = 0, comparisonRows = [];
        let metric = 'probability', personal = [], lots = {}, prices = {}, events = [], selectedPin = null, tapePoint = null;
        const metrics = [...card.querySelectorAll('[data-metric]')];
        const money = n => (n / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const format = n => metric === 'price' ? money(n) : metric === 'volume' ? fmt.format(n) : percent(n);
        const deltaText = d => (d > 0 ? '+' : d < 0 ? '−' : '') + fmt.format(Math.abs(d)) + ' п. п.';
        const seriesFor = id => metric === 'price' && prices[id]?.length ? prices[id] : market.series[id];
        spacer.className = 'forecast-chart-space';
        spacer.setAttribute('aria-hidden', 'true');
        if (!statistics) {
            const trade = document.createElement('button');
            trade.id = 'chartTrade';
            trade.type = 'button';
            trade.className = 'forecast-secondary';
            trade.textContent = 'К сделке по этому исходу';
            card.append(trade);
        }
        const mobileChart = () => !statistics && compact.matches;
        const displayedSides = () => side === 'all' ? market.sides : [side];

        function buildComparison(m) {
            if (statistics) return;
            comparisonRows = m.sides.map(id => {
                const item = document.createElement('li'), name = document.createElement('span'), value = document.createElement('strong');
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                const dot = document.createElementNS(line.namespaceURI, 'circle');
                for (const element of [item, line, dot]) element.style.setProperty('--outcome', 'var(--' + id + ')');
                line.dataset.outcomeLine = id;
                dot.setAttribute('r', '3.5');
                name.textContent = m.answers[id];
                const delta = document.createElement('small'), numbers = document.createElement('div');
                numbers.append(value, delta);
                item.append(name, numbers);
                return { id, item, value, delta, line, dot };
            });
            legend.replaceChildren(...comparisonRows.map(row => row.item));
            comparison.replaceChildren(...comparisonRows.map(row => row.line));
            comparisonDots.replaceChildren(...comparisonRows.map(row => row.dot));
        }

        function setMetric(next) {
            metric = card.dataset.metric = next;
            pinnedAt = pinnedEnd = hoverAt = null;
            for (const button of metrics) button.setAttribute('aria-pressed', String(button.dataset.metric === metric));
            const price = next === 'price', volume = next === 'volume';
            const title = price ? 'Цена сделки, оч.' : volume ? 'Объём, доли' : 'Оценка рынка';
            el('chartTitle').textContent = title;
            slider.setAttribute('aria-label', title + ' по времени');
            sides[2].hidden = price;
            if (sideSelect.options.length) sideSelect.options[0].disabled = price;
            if (market) selectSide(price && side === 'all' ? market.sides.find(id => prices[id].length) || 'yes' : side);
        }
        for (const button of metrics) button.addEventListener('click', () => {
            if (!market || button.dataset.metric === metric) return;
            setMetric(button.dataset.metric);
            refresh();
        });

        function readHistory(uid) {
            const M = window.PhysicsForecast;
            personal = M.participantTrades(market, uid);
            lots = window.ForecastAnalytics.averages(personal);
            prices = Object.fromEntries(market.sides.map(id => [id, []]));
            for (const t of market.trades) {
                prices[t.side].push({ at: t.at, p: t.price, qty: t.qty });
                // A complementary match trades two different contracts. Count it once per side.
                if (t.side !== t.makerSide) prices[t.makerSide].push({ at: t.at, p: t.makerPrice, qty: t.qty });
            }
            events = [{ at: market.openedAt, text: 'Торги открыты' }, ...market.updates.map(item => ({
                at: item.at, text: item.text || 'Новое время закрытия · ' + dated.format(item.endAt) + ' мск'
            }))];
            const close = market.closedAt ?? market.endAt;
            if (close <= clock()) events.push({ at: close, text: 'Торги закрыты' });
            if (market.resolution) {
                const title = market.phase === 'void' ? 'Событие отменено' : 'Итог · ' + market.answers[market.phase];
                events.push({ at: market.resolution.at, text: [title, market.resolution.note].filter(Boolean).join(' · ') });
            }
        }

        function clearDetails() {
            if (statistics) return;
            el('marketDetails').hidden = true;
            el('marketDetails').firstElementChild.replaceChildren();
            selectedPin?.setAttribute('aria-expanded', 'false');
            selectedPin = null;
        }
        el('marketDetails')?.querySelector('button').addEventListener('click', () => {
            selectedPin?.focus({ preventScroll: true });
            clearDetails(); pin(null);
        });

        function showDetails(button) {
            const close = selectedPin === button;
            clearDetails();
            if (close) { pin(null); return; }
            selectedPin = button;
            button.setAttribute('aria-expanded', 'true');
            const panel = el('marketDetails');
            panel.hidden = false;
            for (const t of button.items) {
                const p = document.createElement('p'), b = document.createElement('b');
                b.textContent = dated.format(t.at) + ' мск · ' + (t.text ? 'Событие' : t.action === 'buy' ? 'Покупка' : 'Продажа');
                p.append(b, document.createElement('br'), t.text || ('«' + market.answers[t.side] + '» · ' + t.qty
                    + ' × ' + money(t.price) + ' = ' + money(t.price * t.qty) + ' оч.'));
                panel.firstElementChild.append(p);
            }
            pin(Math.min(button.items[0].at, frame.end));
            if (mobileChart()) panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }

        function drawPins() {
            const { x, y, w, h, start, end } = frame;
            const groups = [], layer = el('marketPins');
            function group(items, news) {
                let prev = null;
                for (const t of items) {
                    if (t.at < start || (t.at > end && (!news || t.at !== market.resolution?.at))) continue;
                    if (!news && side !== 'all' && t.side !== side) continue;
                    const left = clamp(x(Math.min(end, t.at)), 14, w - 14);
                    if (prev && left - prev.left < 29) { prev.items.push(t); continue; }
                    const p = news ? 0 : market.series[t.side][pointAt(market.series[t.side], t.at)].p;
                    const top = news ? 14 : clamp(y(metric === 'price' ? t.price : p), 43, h - 18);
                    prev = { items: [t], left, top, news };
                    groups.push(prev);
                }
            }
            if (metric !== 'volume' && !frame.empty) group(personal, false);
            group(events, true);
            while (layer.childElementCount > groups.length) layer.lastChild.remove();
            groups.forEach(({ items, left, top, news }, index) => {
                let button = layer.children[index];
                if (!button) {
                    button = document.createElement('button');
                    button.type = 'button';
                    button.setAttribute('aria-controls', 'marketDetails');
                    button.setAttribute('aria-expanded', 'false');
                    button.addEventListener('click', () => showDetails(button));
                    layer.append(button);
                }
                const t = items[0], count = items.length;
                button.items = items;
                button.dataset.pin = news ? 'event' : t.action;
                button.textContent = count > 1 ? String(count) : news ? 'i' : t.action === 'buy' ? '+' : '−';
                button.style.left = left + 'px'; button.style.top = top + 'px';
                const title = count > 1 ? (news ? 'События' : 'Мои сделки') + ' · ' + count
                    : news ? t.text : (t.action === 'buy' ? 'Покупка' : 'Продажа') + ' · ' + market.answers[t.side];
                button.title = title + ' · ' + dated.format(t.at) + ' мск';
                button.setAttribute('aria-label', button.title);
            });
        }

        function motionLevel() {
            const mode = document.documentElement.dataset.pageMotion, classes = document.body.classList;
            if (!inView || document.hidden || reduced.matches || mode === 'off' || classes.contains('animations-off')) return 'off';
            return mode === 'medium' || classes.contains('animations-medium') ? 'medium' : 'full';
        }

        function cancelTransitions() {
            for (const id of ['chartSeries', 'chartChange', 'chartVolumes', 'probability']) {
                for (const animation of el(id)?.getAnimations?.() || []) animation.cancel();
            }
        }
        reduced.addEventListener('change', () => { if (reduced.matches) cancelTransitions(); });

        function selectRange(next) {
            tapePoint = null;
            cancelTransitions();
            clearDetails(); range = next; pinnedAt = pinnedEnd = hoverAt = null; reveal = true;
            for (const button of periodButtons) button.setAttribute('aria-pressed', String(button.dataset.range === next));
        }

        function selectSide(next) {
            cancelTransitions();
            tapePoint = null;
            clearDetails(); side = next; card.dataset.side = next; previousPrice = null; reveal = true;
            sideSelect.value = next;
            sideLabel.textContent = sideSelect.selectedOptions[0]?.textContent ?? '';
            probability.hidden = next === 'all' && metric !== 'volume';
            if (legend) legend.hidden = next !== 'all' || metric !== 'probability';
            for (const button of sides) button.setAttribute('aria-pressed', String(button.dataset.chartSide === next));
        }

        function resizeButton(full) {
            const label = full ? 'Свернуть график' : 'Развернуть график';
            expand.setAttribute('aria-label', label); expand.title = label;
            expand.setAttribute('aria-expanded', String(full));
            el('chartDialogQuestion').hidden = !full;
        }
        function restore(focus) {
            if (!spacer.isConnected) return;
            spacer.replaceWith(card); resizeButton(false);
            if (!focus) return;
            expand.focus({ preventScroll: true });
            // WebKit can finish releasing the modal's focus scope after the element has moved.
            requestAnimationFrame(() => {
                if (!dialog.open && !card.closest('[hidden]') && document.activeElement === document.body) {
                    expand.focus({ preventScroll: true });
                }
            });
        }
        function closeExpanded(focus) {
            if (dialog.open) dialog.close();
            restore(focus);
        }
        expand.hidden = typeof dialog.showModal !== 'function';
        expand.addEventListener('click', () => {
            if (dialog.open) { closeExpanded(true); return; }
            if (!market) return;
            spacer.style.height = card.getBoundingClientRect().height + 'px';
            card.replaceWith(spacer); dialog.append(card);
            el('chartDialogQuestion').textContent = market.question;
            resizeButton(true);
            dialog.showModal();
            expand.focus({ preventScroll: true });
            draw(clock());
        });
        dialog.addEventListener('cancel', event => { event.preventDefault(); closeExpanded(true); });
        dialog.addEventListener('close', () => { if (!dialog.open) restore(true); });
        dialog.addEventListener('click', e => { if (e.target === dialog) closeExpanded(true); });

        function reset() {
            closeExpanded(false);
            market = frame = pointer = previousPrice = null; previousTrades = lastSeen = 0; online = false;
            metric = 'probability'; prices = {}; lots = {}; personal = events = [];
            if (!statistics) {
                el('marketPins').replaceChildren();
                setMetric(metric);
            }
            selectRange('all'); selectSide('yes'); tip.hidden = true;
            svg.dataset.live = 'false'; el('chartDialogQuestion').textContent = '';
            el('chartAnnouncement').textContent = '';
            svg.setAttribute('aria-label', 'История вероятности');
            for (const id of ['chartReadout', 'chartPriceTag', 'probability', 'chartState', 'chartDelta', 'chartLow', 'chartHigh', 'chartVolume', 'marketChange', 'marketAverage', 'marketVolume']) {
                const label = el(id);
                if (label) label.textContent = '';
            }
            for (const path of svg.querySelectorAll('path')) path.removeAttribute('d');
            for (const label of [...tip.children, ...el('chartScale').children]) label.textContent = '';
            axis.replaceChildren();
            slider.removeAttribute('aria-valuetext');
        }

        function readPoint() {
            if (!frame) return;
            const { start, end, x, y, h, w, volume, barPaths, live, current } = frame;
            const inspected = hoverAt ?? pinnedAt, at = clamp(inspected ?? end, start, end);
            const all = side === 'all', line = seriesFor(side);
            // A single order can fill at several prices in the same millisecond.
            // Keep the chosen fill until the reader moves the cursor.
            const price = all ? null : tapePoint && hoverAt === null && pinnedAt === at && tapePoint.at === at
                ? tapePoint.price : line[pointAt(line, at)].p;
            const position = inspected === null || start === end ? 100 : 100 * (at - start) / (end - start);
            const sameDay = window.PhysicsForecast.dayKey(at) === window.PhysicsForecast.dayKey(end);
            const timeText = (sameDay ? seconds : dated).format(at);
            const qty = volume ? volume.bins[volume.indexAt(at)] : 0;
            const mobile = mobileChart();
            let description;
            if (metric === 'volume') {
                probability.textContent = fmt.format(inspected === null ? volume.total : qty);
                description = 'Объём за интервал · ' + fmt.format(qty);
            } else if (frame.empty) {
                probability.textContent = '—';
                description = 'Нет сделок';
            } else if (all) {
                description = comparisonRows.map(({ id, value, dot }) => {
                    const series = market.series[id], p = series[pointAt(series, at)].p;
                    const label = percent(p);
                    if (value.textContent !== label) value.textContent = label;
                    if (inspected !== null) {
                        dot.setAttribute('cx', x(at)); dot.setAttribute('cy', y(p));
                    }
                    return market.answers[id] + ' ' + label;
                }).join(', ');
            } else {
                const headline = format(mobile && inspected !== null ? price : current);
                if (probability.textContent !== headline) probability.textContent = headline;
                description = '«' + market.answers[side] + '» ' + format(price) + (metric === 'price' ? ' оч.' : '');
            }
            slider.value = String(position);
            slider.style.setProperty('--cursor-position', position + '%');
            slider.setAttribute('aria-valuetext', timeText + ' по Москве, ' + description + (statistics ? ', объём за интервал ' + fmt.format(qty) : ''));
            el('chartReadout').textContent = timeText + ' мск' + (inspected === null || frame.empty ? '' : metric === 'volume' ? ' · ' + fmt.format(qty) : all ? '' : ' · ' + format(price));
            const trades = statistics || all ? market.trades : prices[side];
            const beforeFirstTrade = !statistics && (!trades.length || trades[0].at > at);
            el('chartState').textContent = inspected !== null ? 'История' : !online ? 'Нет связи'
                : beforeFirstTrade ? 'До первой сделки' : live ? 'Сейчас' : 'При закрытии';
            el('chartState').dataset.state = inspected === null && live && !beforeFirstTrade ? 'live' : 'idle';
            returnButton.hidden = pinnedAt === null;
            previousPoint.disabled = at <= start;
            nextPoint.disabled = at >= end;
            strip.toggleAttribute('data-inspecting', inspected !== null);
            el('chartInspection').setAttribute('visibility', inspected === null ? 'hidden' : 'visible');
            tip.hidden = inspected === null;
            if (inspected === null) return;
            const px = x(at), py = metric === 'volume' ? y(qty) : all || frame.empty ? 8 : y(price);
            el('chartHair').setAttribute('d', 'M' + px + ' 3V' + (h - 2));
            el('chartDot').setAttribute('cx', px); el('chartDot').setAttribute('cy', py);
            tip.children[0].textContent = mobile ? 'История' : metric === 'volume' || frame.empty ? description : all ? 'Все исходы' : market.answers[side] + ' · ' + format(price);
            tip.children[1].textContent = timeText + ' мск';
            el('chartActiveVolume').setAttribute('d', barPaths[volume.indexAt(at)]);
            if (statistics) {
                tip.children[2].textContent = 'Объём за интервал · ' + fmt.format(qty);
            }
            if (compact.matches) return;
            const tw = tip.offsetWidth, th = tip.offsetHeight;
            tip.style.left = clamp(px + tw + 10 < w ? px + 9 : px - tw - 9, 2, w - tw - 2) + 'px';
            tip.style.top = clamp(py > h / 2 ? py - th - 8 : py + 8, 2, h - th - 2) + 'px';
        }

        function draw(at) {
            if (!market || !svg.clientWidth || !svg.clientHeight) return;
            const all = side === 'all', lines = displayedSides().map(seriesFor);
            const bars = metric === 'volume', empty = metric === 'price' && !prices[side].length;
            const cost = !bars && !empty && !all && lots[side]?.qty ? lots[side].average : null;
            const lastMark = Math.max(...lines.map(line => line.at(-1).at));
            const latest = Math.max(market.openedAt, Math.min(online ? Math.max(at, lastMark) : lastSeen, market.closedAt ?? market.endAt));
            const span = rangeSpans[range];
            // Keep a point and its time window steady while a phone user reads or drags the history.
            const frozenEnd = mobileChart() ? pointer?.end ?? pinnedEnd : null;
            const end = Math.min(latest, frozenEnd ?? (pinnedAt === null ? latest : pinnedAt + span));
            const start = Math.max(market.openedAt, end - span, metric === 'price' && !empty ? Math.min(end, lines[0][0].at) : 0);
            const indices = lines.map(points => [pointAt(points, start), pointAt(points, end)]);
            const [points] = lines, [[first, last]] = indices;
            const lastPrice = points[last].p, current = all ? null : points[pointAt(points, latest)].p;
            let low = 100, high = 0;
            for (const [index, line] of lines.entries()) {
                const [from, to] = indices[index];
                for (let i = from; i <= to; i++) {
                    const p = line[i].p;
                    low = Math.min(low, p); high = Math.max(high, p);
                }
            }
            if (tapePoint && pinnedAt === tapePoint.at) {
                low = Math.min(low, tapePoint.price);
                high = Math.max(high, tapePoint.price);
            }
            const w = svg.clientWidth, h = svg.clientHeight, right = w - pad, plotWidth = right - pad;
            const volume = statistics
                ? tradeVolume(market.trades, start, end, plotWidth, market.sides.length > 2 ? side : null)
                : tradeVolume(all ? market.trades : prices[side], start, end, plotWidth);
            const maxBin = Math.max(1, ...volume.bins), tick = Math.ceil(maxBin / 4);
            const { bottom, top, step } = bars ? { bottom: 0, top: tick * 4, step: tick }
                : cost === null ? scaleFor(low, high) : scaleFor(Math.min(low, cost), Math.max(high, cost));
            const band = bars ? 0 : clamp(h * .12, 16, 32), floor = h - band - 12;
            const x = t => end === start ? right : pad + plotWidth * (t - start) / (end - start);
            const y = p => pad + (top - p) / (top - bottom) * (floor - pad);
            const live = online && market.phase === 'open' && at < market.endAt;
            const barPaths = [];
            frame = { start, end, x, y, h, w, volume, live, barPaths, current, empty };
            previousPoint.hidden = nextPoint.hidden = bars || empty || indices.every(([from, to]) => from === to);
            const returnLabel = bars ? 'В конец периода' : live ? 'К текущей цене' : 'К последней цене';
            if (returnButton.getAttribute('aria-label') !== returnLabel || !returnButton.title) {
                returnButton.querySelector('.chart-return-full').textContent = returnLabel;
                returnButton.querySelector('.chart-return-short').textContent = live ? 'Сейчас' : 'В конец';
                returnButton.setAttribute('aria-label', returnLabel);
                returnButton.title = returnLabel;
            }
            svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
            el('chartGradient').setAttribute('y2', floor);
            let grid = '';
            const ticks = el('chartScale').children;
            for (let i = 0; i < ticks.length; i++) {
                const value = top - i * step, py = y(value);
                ticks[i].textContent = format(value);
                ticks[i].style.top = py + 'px';
                ticks[i].style.visibility = empty || !bars && !all && Math.abs(py - y(lastPrice)) < 16 ? 'hidden' : '';
                grid += 'M' + pad + ' ' + py + 'H' + right;
            }
            el('chartGrid').setAttribute('d', grid);
            const timeMarks = timeTicks(start, end, plotWidth, parseFloat(getComputedStyle(axis).fontSize));
            let timeGrid = '';
            while (axis.children.length > timeMarks.length) axis.lastElementChild.remove();
            timeMarks.forEach(({ fraction, label, align }, index) => {
                const tick = axis.children[index] || axis.appendChild(document.createElement('span'));
                tick.textContent = label; tick.dataset.align = align;
                tick.style.left = (fraction * 100) + '%';
                if (align === 'middle') timeGrid += 'M' + (pad + plotWidth * fraction) + ' ' + pad + 'V' + floor;
            });
            el('chartTimeGrid').setAttribute('d', timeGrid);
            let labels;
            if (bars) labels = 'Объём · ' + fmt.format(volume.total);
            else if (empty) labels = 'Нет сделок';
            else if (all) {
                labels = comparisonRows.map(({ id, line, delta }, i) => {
                    const [from, to] = indices[i];
                    delta.textContent = deltaText(lines[i][to].p - lines[i][from].p);
                    line.setAttribute('d', stepPath(lines[i], from, to, x, y, start, end, plotWidth));
                    return market.answers[id] + ' ' + percent(lines[i][to].p);
                }).join(', ');
            } else {
                labels = '«' + market.answers[side] + '» ' + format(lastPrice);
                const path = stepPath(points, first, last, x, y, start, end, plotWidth);
                el('chartLine').setAttribute('d', path);
                el('chartArea').setAttribute('d', path + 'V' + floor + 'H' + x(start) + 'Z');
                el('chartGuide').setAttribute('d', 'M' + pad + ' ' + y(lastPrice) + 'H' + right);
                el('chartMarker').setAttribute('transform', 'translate(' + right + ' ' + y(lastPrice) + ')');
                el('chartPriceTag').textContent = format(lastPrice); el('chartPriceTag').style.top = y(lastPrice) + 'px';
            }
            {
                const binWidth = plotWidth / volume.bins.length;
                volume.bins.forEach((qty, i) => {
                    const height = bars ? floor - y(qty) : Math.max(1, band * qty / maxBin);
                    const left = pad + i * binWidth + 1;
                    barPaths.push(qty ? 'M' + left + ' ' + (bars ? floor : h - 2) + 'v-' + height + 'h' + Math.max(1, binWidth - 2) + 'v' + height + 'Z' : '');
                });
                el('chartVolumes').setAttribute('d', barPaths.join(''));
            }
            svg.dataset.live = String(live && end === latest);
            svg.setAttribute('aria-label', market.question + ' · ' + labels
                + (empty ? '' : '. Шкала от ' + format(bottom) + ' до ' + format(top) + '.'));
            if (statistics) {
                el('chartLow').textContent = percent(low); el('chartHigh').textContent = percent(high);
                el('chartVolume').textContent = fmt.format(volume.total);
                const delta = lastPrice - points[first].p;
                el('chartDelta').hidden = !delta;
                el('chartDelta').dataset.direction = delta > 0 ? 'up' : 'down';
                el('chartDelta').textContent = (delta > 0 ? '+' : '−') + fmt.format(Math.abs(delta)) + ' п. п.';
            }
            if (!statistics) {
                card.toggleAttribute('data-empty', empty);
                el('marketEmpty').hidden = !(empty || bars && !volume.total);
                el('marketEmpty').textContent = empty ? 'По этому исходу ещё не было сделок' : 'За период не было сделок';
                el('marketChange').textContent = metric === 'probability' && !all ? 'За период ' + deltaText(lastPrice - points[first].p) : '';
                el('marketVolume').textContent = (bars ? 'За период' : 'Объём') + ' · ' + fmt.format(volume.total) + ' дол.';
                el('marketAverage').textContent = cost === null ? '' : 'Средняя покупка · ' + money(cost) + ' оч.';
                el('marketCostLine').setAttribute('d', cost === null ? '' : 'M' + pad + ' ' + y(cost) + 'H' + right);
                drawPins();
            }
            readPoint();
            const motion = motionLevel();
            if (motion !== 'off') {
                if (reveal) {
                    const frames = motion === 'full'
                        ? [{ opacity: .2, clipPath: 'inset(0 95% 0 0)' }, { opacity: 1, clipPath: 'inset(0)' }]
                        : [{ opacity: .65 }, { opacity: 1 }];
                    el('chartSeries').animate?.(frames, { duration: motion === 'full' ? 380 : 160, easing: 'ease-out' });
                } else if (live && latest === end && !(mobileChart() && (pinnedAt !== null || hoverAt !== null))) {
                    if (!all && previousPrice !== null && current !== previousPrice) {
                        const frames = [{ opacity: .62 }, { opacity: 1 }];
                        if (motion === 'full') {
                            frames[0].transform = current > previousPrice ? 'translateY(4px)' : 'translateY(-4px)';
                            frames[1].transform = 'translateY(0)';
                        }
                        probability.animate?.(frames, { duration: 220, easing: 'ease-out' });
                        if (motion === 'full' && last > first) {
                            const change = el('chartChange');
                            change.setAttribute('d', 'M' + x(points[last].at) + ' ' + y(points[last - 1].p) + 'V' + y(current) + 'H' + right);
                            change.animate?.([{ opacity: .75 }, { opacity: 0 }], { duration: 550, easing: 'ease-out' });
                        }
                    }
                    if (statistics && motion === 'full' && market.trades.length > previousTrades) {
                        el('chartVolumes').animate?.([{ opacity: 1 }, { opacity: .5 }], { duration: 320 });
                    }
                }
            }
            previousPrice = current; previousTrades = market.trades.length; reveal = false;
        }

        function update(next, connected, uid) {
            if (market?.id !== next.id) {
                reset();
                const compactChoices = next.sides.length === 2 && next.sides.every(id => next.answers[id].length <= 12);
                sides[0].parentElement.hidden = !compactChoices;
                sideSelect.parentElement.hidden = compactChoices;
                sideSelect.replaceChildren(...next.sides.map(id => new Option(next.answers[id], id)));
                if (!statistics) sideSelect.prepend(new Option('Все исходы', 'all'));
                for (const button of sides) if (button.dataset.chartSide !== 'all') button.textContent = next.answers[button.dataset.chartSide];
                buildComparison(next);
                selectSide(!statistics && next.sides.length > 2 ? 'all' : next.sides[0]);
            }
            const at = clock();
            const lastMark = Math.max(...next.sides.map(id => next.series[id].at(-1).at));
            if (connected || online) lastSeen = Math.max(at, lastMark);
            else if (!lastSeen) lastSeen = lastMark;
            market = next; online = connected;
            if (!statistics) readHistory(uid);
            refresh();
        }
        function tick(at) { if (frame?.live && inView) draw(at); }
        function refresh() {
            if (!statistics) el('chartTrade').hidden = !market || side === 'all' || window.PhysicsForecast.status(market, clock()) !== 'open';
            draw(clock());
        }
        function fromPointer(event) {
            const rect = svg.getBoundingClientRect();
            const ratio = clamp((event.clientX - rect.left - pad) / Math.max(1, rect.width - 2 * pad), 0, 1);
            return frame.start + ratio * (frame.end - frame.start);
        }
        for (const button of periodButtons) button.addEventListener('click', () => {
            if (button.dataset.range !== range) { selectRange(button.dataset.range); draw(clock()); }
        });
        for (const button of sides) button.addEventListener('click', () => {
            if (button.dataset.chartSide !== side) { selectSide(button.dataset.chartSide); refresh(); }
        });
        sideSelect.addEventListener('change', () => { selectSide(sideSelect.value); refresh(); });
        function pin(at, announce = true, trade = null) {
            tapePoint = trade;
            if (at === null || !selectedPin?.items.some(t => Math.min(t.at, frame.end) === at)) clearDetails();
            hoverAt = null; pinnedAt = at;
            pinnedEnd = at === null ? null : frame.end;
            if (at === null) draw(clock()); else readPoint();
            if (announce) el('chartAnnouncement').textContent = el('chartState').textContent + '. ' + slider.getAttribute('aria-valuetext');
        }
        function step(forward) {
            if (!frame) return;
            const times = displayedSides().map(id => adjacentTime(seriesFor(id), frame.start, frame.end, pinnedAt ?? frame.end, forward))
                .filter(time => time !== null);
            const at = times.length ? (forward ? Math.min(...times) : Math.max(...times)) : null;
            if (at !== null) pin(forward && at === frame.end ? null : at);
        }
        previousPoint.addEventListener('click', () => step(false));
        nextPoint.addEventListener('click', () => step(true));
        slider.addEventListener('input', () => {
            if (!frame) return;
            const ratio = slider.valueAsNumber / 100;
            pin(ratio >= 1 ? null : frame.start + ratio * (frame.end - frame.start), false);
        });
        returnButton.addEventListener('click', event => {
            pin(null);
            if (event.detail === 0) slider.focus({ preventScroll: true });
        });

        function releasePointer() {
            pointer = hoverAt = null;
            if (scheduledReading) cancelAnimationFrame(scheduledReading);
            scheduledReading = 0; readPoint();
        }
        svg.addEventListener('pointerdown', event => {
            if (!event.isPrimary) { releasePointer(); return; }
            if (!frame || event.button !== 0) return;
            pointer = { x: event.clientX, y: event.clientY, id: event.pointerId, dragging: false,
                end: event.pointerType === 'mouse' ? null : frame.end };
            if (svg.setPointerCapture && event.isTrusted) svg.setPointerCapture(event.pointerId);
        });
        svg.addEventListener('pointermove', event => {
            if (!frame || !event.isPrimary || (pointer && pointer.id !== event.pointerId)) return;
            if (!pointer && event.pointerType !== 'mouse') return;
            if (pointer && !pointer.dragging && event.pointerType !== 'mouse') {
                const dx = Math.abs(event.clientX - pointer.x), dy = Math.abs(event.clientY - pointer.y);
                if (Math.max(dx, dy) < 6) return;
                if (dy >= dx) { releasePointer(); return; }
                pointer.dragging = true;
            }
            hoverAt = fromPointer(event);
            if (!scheduledReading) scheduledReading = requestAnimationFrame(() => { scheduledReading = 0; readPoint(); });
        });
        svg.addEventListener('pointerup', event => {
            if (!frame || pointer?.id !== event.pointerId) return;
            // A native scroll may end without delivering an intermediate move to this element.
            const dx = Math.abs(event.clientX - pointer.x), dy = Math.abs(event.clientY - pointer.y);
            if (event.pointerType !== 'mouse' && !pointer.dragging && dy >= 6 && dy >= dx) { releasePointer(); return; }
            pointer = null; pin(fromPointer(event));
        });
        svg.addEventListener('pointercancel', releasePointer);
        svg.addEventListener('lostpointercapture', event => { if (pointer?.id === event.pointerId) releasePointer(); });
        svg.addEventListener('pointerleave', event => {
            if (!pointer || !svg.hasPointerCapture?.(event.pointerId)) releasePointer();
        });
        new ResizeObserver(() => draw(clock())).observe(svg);
        new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting; svg.dataset.visible = String(inView);
            if (inView) draw(clock());
        }).observe(card);
        // An explicit choice in the ticket follows through to the chart. Browsing
        // the chart itself must never change an order that is being prepared.
        function followOutcome(id) {
            if (!market?.sides.includes(id) || id === side) return;
            selectSide(id);
            refresh();
        }
        function inspectTrade(trade) {
            if (!market || statistics || !market.sides.includes(trade.side)) return;
            setMetric('price');
            selectSide(trade.side);
            if (!frame || trade.at < frame.start || trade.at > frame.end) selectRange('all');
            refresh();
            pin(trade.at, true, trade);
            draw(clock());
        }
        return { update, tick, reset, followOutcome, inspectTrade };
    };
}());
