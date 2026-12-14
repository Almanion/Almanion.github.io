(function () {
    'use strict';
    const M = typeof module === 'object' ? require('./physics-forecast-core') : window.PhysicsForecast;

    function averages(trades) {
        const lots = {};
        for (const { side, action, qty, price } of trades) {
            const lot = lots[side] ||= { average: 0, qty: 0 };
            if (action === 'buy') {
                lot.average = (lot.qty * lot.average + price * qty) / (lot.qty + qty);
                lot.qty += qty;
            } else {
                lot.qty -= qty;
                if (!lot.qty) lot.average = 0;
            }
        }
        return lots;
    }

    // One point per winning share. Include proceeds of previous sales and all other outcomes.
    function scenarios(m, uid, order, plan) {
        const pos = M.position(m, uid);
        const sign = order?.action === 'buy' ? 1 : -1;
        return m.sides.map(side => {
            const current = pos.cash + 100 * pos[side];
            const payout = order?.side === side ? 100 : 0;
            const after = plan ? current + sign * (payout * plan.filled - plan.cash) : current;
            const full = plan?.left ? after + sign * plan.left * (payout - order.limit) : after;
            return { side, current, after, full };
        });
    }

    function depth(plan) {
        const levels = [];
        for (const { price, qty } of plan.fills) {
            const prev = levels.at(-1);
            if (prev?.price === price) prev.qty += qty;
            else levels.push({ price, qty });
        }
        return levels;
    }

    // Reconstruct value changes per event independently. The cash leg already includes
    // reserved points. An unfilled order never deducts its reserve from portfolio value.
    function timeline(state, uid, now) {
        const changes = new Map();
        const add = (at, amount) => changes.set(at, (changes.get(at) || 0) + amount);
        for (const event of state.funding) if (event.uid === uid) add(event.at, event.delta);
        for (const m of state.markets.values()) {
            if (!m.positions.has(uid)) continue;
            const actions = M.participantTrades(m, uid);
            const prices = {}, qty = {};
            for (const side of m.sides) {
                for (const item of m.series[side]) actions.push({ at: item.at, side, p: item.p });
                qty[side] = prices[side] = 0;
            }
            actions.sort((a, b) => a.at - b.at);
            let cash = 0, last = 0;
            for (const event of actions) {
                const { side, at } = event;
                if (event.p !== undefined) prices[side] = event.p;
                else {
                    const amount = event.action === 'buy' ? event.qty : -event.qty;
                    cash -= amount * event.price;
                    qty[side] += amount;
                }
                const value = cash + m.sides.reduce((sum, id) => sum + prices[id] * qty[id], 0);
                if (value !== last) add(at, value - last);
                last = value;
            }
            if (m.resolution) add(m.resolution.at, M.settlement(m, uid).net - last);
        }
        const items = [...changes].sort(([a], [b]) => a - b);
        let value = M.INITIAL;
        const line = [{ at: Math.min(now, items[0]?.[0] ?? now) - 1, p: value }];
        for (const [at, delta] of items) {
            value += delta;
            if (Math.round(value) !== line.at(-1).p) line.push({ at, p: Math.round(value) });
        }
        return line;
    }

    function portfolio(state, uid, now) {
        let settled = 0, open = 0, reserved = 0, pending = 0, value = 0;
        const positions = [], finished = [], orders = [];
        for (const m of state.markets.values()) {
            const phase = M.status(m, now), pos = M.position(m, uid);
            const result = M.settlement(m, uid);
            if (result) {
                settled += result.net;
                if (m.positions.has(uid)) finished.push({ m, result });
                continue;
            }
            const held = M.held(m, uid, now);
            reserved += held.cash;
            pending += Math.max(0, pos.cash - held.cash);
            if (phase === 'open') {
                for (const order of m.orders) if (order.actor === uid) orders.push({ m, order });
            }
            if (!m.positions.has(uid)) continue;
            const lots = averages(M.participantTrades(m, uid));
            const holdings = m.sides.filter(side => pos[side]).map(side => {
                const mark = m.series[side].at(-1).p;
                const sale = M.instantSale(state, m, uid, side, now);
                return { side, qty: pos[side], reserve: held[side], average: lots[side].average, value: mark * pos[side], sale };
            });
            const worth = holdings.reduce((sum, item) => sum + item.value, 0);
            const net = worth + pos.cash;
            positions.push({ m, phase, holdings, net, worth, cases: scenarios(m, uid) });
            open += net;
            value += worth;
        }
        const free = M.available(state, uid, undefined, now);
        const total = free + reserved + pending + value;
        positions.sort((a,b) => a.m.endAt - b.m.endAt);
        finished.sort((a,b) => b.m.resolution.at - a.m.resolution.at);
        return { total, free, reserved, pending, value, open, settled, positions, finished, orders };
    }

    function activity(m) {
        const players = new Set();
        let qty = 0, sold = 0, bought = 0, peer = 0;
        for (const t of m.trades) {
            qty += t.qty;
            players.add(t.taker);
            if (t.maker !== M.MAKER) { players.add(t.maker); peer += t.qty; }
            else if (t.action === 'buy') sold += t.qty;
            else bought += t.qty;
        }
        const label = !qty ? 'До первой сделки' : players.size < 3 ? 'Мало участников' : qty < 10 ? 'Малый объём' : '';
        return { participants:players.size, qty, sold, bought, peer, label };
    }

    const api = { activity, averages, scenarios, depth, portfolio, timeline };
    if (typeof module === 'object') module.exports = api;
    else window.ForecastAnalytics = api;
}());
