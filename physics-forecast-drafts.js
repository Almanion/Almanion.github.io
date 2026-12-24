(function () {
    'use strict';
    const M = window.PhysicsForecast;
    const $ = id => document.getElementById(id);
    const key = 'almanion:forecast:trade-drafts:v1';

    // A trade draft is just typed input, never a quote, a balance, a review or
    // a journal command. Recompute the entire estimate after an explicit resume.
    function valid(draft) {
        if (!draft || typeof draft.id !== 'string' || !Number.isSafeInteger(draft.openedAt)
            || !M.SIDE_IDS.includes(draft.side) || !['buy','sell'].includes(draft.action)
            || !['market','limit'].includes(draft.mode) || !['points','shares'].includes(draft.unit)
            || (draft.action === 'sell' && draft.unit !== 'shares')) return false;
        const sizePattern = draft.unit === 'points' ? /^\d{0,7}(?:[.,]\d{0,2})?$/ : /^\d{0,3}$/;
        return typeof draft.size === 'string' && sizePattern.test(draft.size)
            && typeof draft.price === 'string' && (draft.mode === 'market' ? !draft.price : /^\d{0,2}(?:[.,]\d{0,2})?$/.test(draft.price))
            && !!(draft.size || draft.price);
    }

    window.createForecastTradeDrafts = function ({ now, readPoints, points, shares }) {
        const drafts = new Map(), form = $('tradeForm');
        const prompt = $('tradeDraft'), resume = $('resumeTrade'), discard = $('discardTrade');
        let owner = '', editing = '', shown = null;

        function write() {
            try {
                if (!drafts.size) sessionStorage.removeItem(key);
                else sessionStorage.setItem(key, JSON.stringify({ owner, entries:[...drafts.values()] }));
            } catch {
                // Continue in memory and avoid reviving a stale amount on refresh.
                try { sessionStorage.removeItem(key); } catch { /* Storage is optional. */ }
            }
        }

        function hide() {
            prompt.hidden = true;
            shown = null;
            $('ticketTitle').textContent = 'Сделка';
            $('draftTradeSize').textContent = $('draftTradeSide').textContent = '';
        }

        function activate(uid) {
            owner = uid || '';
            drafts.clear(); editing = ''; hide();
            try {
                const saved = JSON.parse(sessionStorage.getItem(key));
                if (!saved) return;
                if (owner && saved.owner === owner && Array.isArray(saved.entries)) {
                    for (const draft of saved.entries) if (valid(draft)) drafts.set(draft.id, draft);
                }
            } catch { /* Bad or unavailable storage must not block trading. */ }
            write();
        }

        function matches(draft, market) {
            return draft && market && draft.id === market.id && draft.openedAt === market.openedAt
                && market.sides.includes(draft.side) && M.status(market, now()) === 'open';
        }

        function prune(markets) {
            const count = drafts.size;
            for (const [id, draft] of drafts) if (!matches(draft, markets.get(id))) drafts.delete(id);
            if (drafts.size !== count) write();
        }

        function forget(id) {
            if (drafts.delete(id)) write();
            if (id === editing) editing = '';
            if (id === shown?.id) hide();
        }

        function capture(market, explicit = false) {
            if (!owner || !market || M.status(market, now()) !== 'open') return;
            const { id, openedAt } = market;
            const { action, side, execution } = form.elements;
            const old = drafts.get(id);
            // A suggested size from the wallet or a different outcome is not
            // a new draft until the player actually edits the price or size.
            if (!explicit && (!old || editing !== id || old.action !== action.value || old.side !== side.value)) return;
            const unit = action.value === 'buy' ? $('buyUnit').value : 'shares';
            const draft = { id, openedAt, side:side.value, action:action.value, mode:execution.value, unit,
                size:$(unit === 'points' ? 'budget' : 'quantity').value.trim(),
                price:execution.value === 'limit' ? $('limitPrice').value.trim() : '' };
            if (!valid(draft)) { forget(id); return; }
            editing = id;
            drafts.set(id, draft);
            if (shown) hide();
            write();
        }

        function render(market, busy, connected) {
            const draft = drafts.get(market?.id);
            if (!matches(draft, market) || editing === draft.id) {
                if (shown) hide();
                return;
            }
            resume.disabled = busy || !connected;
            discard.disabled = busy;
            if (shown === draft) return;
            const buy = draft.action === 'buy', byBudget = draft.unit === 'points';
            const value = byBudget ? readPoints(draft.size) : Number(draft.size);
            const volume = value > 0 ? (byBudget ? 'до ' + points(value) : shares(value)) : 'уточни объём';
            const limit = readPoints(draft.price);
            const price = draft.mode === 'market' ? 'сразу' : !(limit > 0 && limit < 100) ? 'уточни цену'
                : (buy ? 'до ' : 'от ') + points(limit) + ' за долю';
            $('draftTradeSize').textContent = (buy ? 'Покупка' : 'Продажа') + ' · ' + volume;
            $('draftTradeSide').textContent = market.answers[draft.side] + ' · ' + price;
            $('draftTradeSide').style.setProperty('--outcome', 'var(--' + draft.side + ')');
            $('ticketTitle').textContent = 'Новая сделка';
            shown = draft;
            prompt.hidden = false;
        }

        function take(market) {
            if (!matches(shown, market) || resume.disabled) return;
            const draft = shown;
            editing = draft.id;
            hide();
            return draft;
        }

        function leave() { editing = ''; hide(); }
        return { activate, prune, capture, render, take, forget, leave, has: id => drafts.has(id) };
    };
}());
