(function () {
    'use strict';
    const M = window.PhysicsForecast, A = window.ForecastAnalytics;
    const $ = id => document.getElementById(id);
    const stamp = new Intl.DateTimeFormat('ru-RU', { timeZone:'Europe/Moscow', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' });
    window.createForecastDesk = function ({ node, points, amount, shares, now, session, visit }) {
        const panel = $('portfolioFull');
        let section = 'holdings', days = 0, graph;
        function money(value, signed = true) {
            const rounded = Math.round(value) || 0;
            const label = node('strong', (signed && rounded > 0 ? '+' : '') + points(rounded));
            if (signed) label.dataset.sign = Math.sign(rounded);
            return label;
        }
        function metric(title, value) {
            const row = node('div'), dd = node('dd');
            dd.append(value);
            row.append(node('dt', title), dd);
            return row;
        }
        const calculations = new WeakMap();
        function impact(target, m, uid, order, plan, source = target) {
            const rows = A.scenarios(m, uid, order, plan);
            const levels = A.depth(plan);
            const key = JSON.stringify([uid, m.id, order.action, order.side, order.mode]);
            const signature = JSON.stringify([key, rows, levels, order.qty, order.limit]);
            target.hidden = false;
            if (source === target && target.firstChild && calculations.get(target)?.signature === signature) return;
            const previous = calculations.get(source);
            const fullInitially = !!plan.left && (previous?.key === key ? previous.full : !plan.filled);
            const calculation = { key, signature, full: fullInitially };
            const expanded = previous?.key === key && source.querySelector('details')?.open;
            calculations.set(target, calculation);
            const table = node('table', undefined, 'scenario-table');
            const title = node('caption', 'Итог всей позиции, оч.');
            const header = node('tr');
            table.append(title, header);
            for (const name of ['Исход', 'Сейчас', 'После']) header.append(node('th', name));
            const toValue = v => {
                const cell = node('td', (v > 0 ? '+' : '') + amount(v));
                cell.dataset.sign = Math.sign(v);
                return cell;
            };
            const body = node('tbody');
            table.append(body);
            const draw = full => {
                body.replaceChildren(...rows.map(row => {
                    const tr = node('tr'), th = node('th', m.answers[row.side]);
                    th.scope = 'row';
                    if (row.side === order.side) tr.className = 'selected';
                    tr.append(th, toValue(row.current), toValue(full ? row.full : row.after));
                    return tr;
                }));
            };
            draw(fullInitially);
            target.replaceChildren();
            // A price warning must remain visible even when the detailed
            // calculations are folded. Confirmation always shows every row.
            if (levels.length) {
                const first = levels[0].price, last = levels.at(-1).price;
                const change = Math.abs(last - first);
                if (change >= 5 || change / first >= .1) {
                    target.append(node('p', 'Цена заметно меняется. Первая доля — ' + points(first) + ', последняя — ' + points(last) + '.', 'impact-warning'));
                }
            }
            if (target.id === 'tradeImpact') {
                const details = node('details', undefined, 'impact-disclosure');
                details.open = !!expanded;
                details.append(node('summary', 'Цены и результат по исходам'));
                target.append(details);
                target = details;
            }
            if (levels.length) {
                const block = node('div', undefined, 'impact-depth');
                block.append(node('b', 'Исполнение сейчас'));
                let max = Math.max(...levels.map(l => l.qty));
                for (const { qty, price } of levels) {
                    const line = node('div', undefined, 'impact-level');
                    line.style.setProperty('--level', (qty / max * 100) + '%');
                    line.append(node('span', shares(qty) + ' × ' + amount(price)), node('strong', points(qty * price)));
                    block.append(line);
                }
                target.append(block);
            }
            if (plan.left) {
                const group = node('div', undefined, 'impact-switch');
                for (const [label, full] of [['Сразу', false], ['Если всё исполнится', true]]) {
                    const b = node('button', label);
                    b.type = 'button';
                    b.setAttribute('aria-pressed', String(fullInitially === full));
                    b.onclick = () => {
                        calculation.full = full;
                        for (const button of group.children) button.setAttribute('aria-pressed', String(button === b));
                        draw(full);
                    };
                    group.append(b);
                }
                target.append(group);
                target.append(node('p', 'Остаток · ' + shares(plan.left) + ' по ' + points(order.limit) + '. Для полного исполнения взята цена заявки.', 'forecast-footnote'));
            }
            target.append(table);
        }

        function readWealth() {
            if (!graph) return;
            const slider = $('wealthTime'), fraction = slider.valueAsNumber / 1000;
            const { line, start, end } = graph;
            const t = start + (end - start) * fraction;
            const value = line[window.ForecastSeries.pointAt(line, t)].p;
            const label = (fraction === 1 ? 'Сейчас' : stamp.format(t) + ' мск') + ' · ' + points(value);
            $('wealthReading').textContent = label;
            slider.setAttribute('aria-valuetext', label);
            $('wealthCursor').setAttribute('d', 'M' + (fraction * 559) + ' 0V130');
        }
        function wealth(data, state, uid, at) {
            const line = A.timeline(state, uid, at);
            const end = Math.max(at, line.at(-1).at);
            const start = days ? end - days * M.DAY : Math.min(line[0].at, end - 60000);
            graph = { line, start, end };
            const first = window.ForecastSeries.pointAt(line, start);
            let low = line[first].p, high = low;
            for (let i = first + 1; i < line.length; i++) {
                low = Math.min(low, line[i].p);
                high = Math.max(high, line[i].p);
            }
            const x = t => (t - start) / (end - start) * 560;
            const y = p => 65 - (p - (low + high) / 2) / Math.max(10, high - low) * 108;
            const path = window.ForecastSeries.stepPath(line, first, line.length - 1, x, y, start, end, 560);
            $('wealthLine').setAttribute('d', path);
            $('wealthArea').setAttribute('d', path + 'V130H0Z');
            $('portfolioTotal').textContent = points(Math.round(data.total));
            const change = line.at(-1).p - line[first].p;
            $('wealthDelta').replaceChildren('За период с начислениями · ', money(change));
            $('wealthAxis').replaceChildren(node('span', stamp.format(start)), node('span', stamp.format(end)));
            for (const b of $('wealthRanges').children) b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days));
            readWealth();
            const numbers = [metric('Доступно везде', money(data.free, false)), metric('Резерв заявок', money(data.reserved, false)),
                metric('Оценка долей', money(data.value, false))];
            if (data.pending) numbers.push(metric('Доступно только в своих событиях', money(data.pending, false)));
            numbers.push(metric('Открытые события', money(data.open)), metric('Завершённые', money(data.settled)));
            if (state.adjustments.get(uid)) numbers.push(metric('Изменения владельца', money(state.adjustments.get(uid))));
            $('wealthNumbers').replaceChildren(...numbers);
        }
        $('wealthTime').oninput = readWealth;
        $('wealthRanges').onclick = e => {
            const b = e.target.closest('[data-days]');
            if (!b) return;
            days = Number(b.dataset.days);
            $('wealthTime').value = '1000';
            render();
        };
        function action(title, m, key, value) {
            const button = node('button', title, 'forecast-secondary');
            button.type = 'button';
            button.dataset.jump = m.id;
            if (key) button.dataset[key] = value;
            return button;
        }
        function render() {
            if (!panel.open) return;
            const { state, uid, connected, busy } = session(), at = now();
            const data = A.portfolio(state, uid, at);
            wealth(data, state, uid, at);
            const groups = { holdings:data.positions, orders:data.orders, settled:data.finished };
            for (const b of panel.querySelectorAll('[data-panel]')) {
                b.setAttribute('aria-pressed', String(b.dataset.panel === section));
                b.dataset.count = groups[b.dataset.panel].length;
            }
            const list = $('deskList'), focused = document.activeElement;
            const restore = list.contains(focused) ? JSON.stringify(focused.dataset) : '';
            const items = groups[section].map(({ m, holdings, net, phase, cases, order, result }) => {
                const card = node('section', undefined, 'forecast-panel desk-card');
                const heading = node('div', undefined, 'desk-heading');
                const open = action(m.question, m);
                heading.append(open);
                if (!order) heading.append(money(result?.net ?? net));
                card.append(heading);
                if (order) {
                    const buy = order.action === 'buy';
                    card.append(node('b', (buy ? 'Покупка' : 'Продажа') + ' · ' + m.answers[order.side]),
                        node('p', shares(order.qty) + ' по ' + points(order.limit) + ' · резерв ' + (buy ? points(order.qty * order.limit) : shares(order.qty))),
                        action('К заявке', m, 'order', order.id));
                } else if (result) {
                    card.append(node('p', window.ForecastLedger.phaseLabel(m, m.phase) + ' · ' + stamp.format(m.resolution.at) + ' мск'));
                } else {
                    if (phase === 'lock') card.append(node('p', 'Торги закрыты · ждём итог', 'forecast-footnote'));
                    if (!holdings.length) card.append(node('p', 'Все доли проданы. Результат станет окончательным после объявления итога.', 'forecast-footnote'));
                    for (const h of holdings) {
                        const row = node('div', undefined, 'desk-holding');
                        const stats = node('dl', undefined, 'desk-numbers');
                        stats.append(metric('Средняя покупка', points(h.average)), metric('Текущая стоимость', money(h.value, false)));
                        if (h.reserve) stats.append(metric('В продаже', shares(h.reserve)));
                        row.append(node('b', m.answers[h.side] + ' · ' + shares(h.qty)), stats);
                        if (phase === 'open' && h.sale.free) {
                            const label = !connected ? 'Нет связи' : h.sale.qty ? shares(h.sale.qty) + ' за ' + points(h.sale.cash)
                                : h.sale.error === 'own' ? 'Своя встречная заявка' : 'Нет покупателей';
                            stats.append(metric('Продать сейчас', label));
                            const sell = action(h.sale.qty ? 'Продать' : 'К рынку', m, h.sale.qty ? 'sell' : null, h.side);
                            sell.disabled = !connected;
                            row.append(sell);
                        }
                        card.append(row);
                    }
                    if (holdings.length) {
                        const outcomes = node('dl', undefined, 'desk-numbers desk-cases');
                        for (const c of cases) outcomes.append(metric(m.answers[c.side], money(c.current)));
                        card.append(node('h4', 'Итог по событию при победе'), outcomes);
                    }
                }
                for (const b of card.querySelectorAll('button')) if (busy) b.disabled = true;
                return card;
            });
            const empty = { holdings:'Нет позиций в открытых событиях.', orders:'Нет заявок в ожидании сделки.', settled:'Нет завершённых событий с твоими сделками.' };
            list.replaceChildren(...(items.length ? items : [node('p', empty[section], 'forecast-panel')]));
            if (restore) ([...list.querySelectorAll('button')].find(b => JSON.stringify(b.dataset) === restore) ||
                panel.querySelector('[aria-pressed=true][data-panel]')).focus({ preventScroll:true });
        }
        for (const b of panel.querySelectorAll('[data-panel]')) b.onclick = () => {
            section = b.dataset.panel;
            render();
            b.scrollIntoView({ block:'nearest' });
        };
        $('deskList').onclick = e => {
            const b = e.target.closest('[data-jump]');
            if (!b || b.disabled) return;
            panel.close();
            visit(b.dataset);
        };
        function open(tab = 'holdings') {
            section = tab;
            $('portfolio').open = false;
            $('wealthTime').value = '1000';
            panel.showModal();
            render();
            panel.querySelector('.desk-scroll').scrollTop = 0;
            if (tab === 'orders') panel.querySelector('[data-panel=orders]').scrollIntoView({ block:'start' });
        }
        $('openPortfolio').onclick = () => open();
        panel.addEventListener('close', () => {
            if (document.activeElement === document.body && !$('portfolio').hidden) $('walletToggle').focus({ preventScroll:true });
        });

        function reset() {
            graph = null;
            if (panel.open) panel.close();
            for (const id of ['deskList','wealthNumbers','portfolioTotal','wealthReading','wealthAxis','wealthDelta']) $(id).replaceChildren();
            for (const id of ['wealthLine','wealthArea','wealthCursor']) $(id).removeAttribute('d');
        }
        return { open, impact, signature: target => calculations.get(target)?.signature, update() { render(); }, reset };
    };
}());
