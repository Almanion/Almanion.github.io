(function () {
    'use strict';
    const publicNotes = /^(?:physics(?:-10|-exam)?|chemistry(?:-10)?|math|geometry(?:-formulas)?|likbez|literature-10|russian-ege)\.html$/;
    const selector = '[data-note-block], [data-kc-id]';
    const legacy = 'p, figure, table, .definition-box, .formula-box, .experiment-box, .derivation-box, .proof-box, .accent-word-card';
    const key = page => 'almanion.reading.' + page;
    function read(page) {
        if (!publicNotes.test(page)) return null;
        try { return JSON.parse(localStorage.getItem(key(page))); } catch (_) { return null; }
    }
    function address(element) {
        const topic = element?.closest('.topic[id], .content-section[id]');
        const page = location.pathname.split('/').pop();
        if (!topic || !publicNotes.test(page)) return null;
        const block = element.closest(selector) || element.closest(legacy);
        let id = block?.dataset.noteBlock || block?.dataset.kcId;
        if (!id && block && topic.contains(block)) id = '~' + Array.from(topic.querySelectorAll(legacy)).indexOf(block);
        return { page, topic: topic.id, block: id || '', title: topic.querySelector('.topic-title,.part-title,h2,h3')?.textContent.trim() || topic.id };
    }
    function track() {
        const main = document.querySelector('.main-content');
        const page = location.pathname.split('/').pop();
        if (!main || !publicNotes.test(page)) return;
        const url = new URL(location.href);
        const resume = url.searchParams.has('resume') ? read(page) : null;
        const block = url.searchParams.get('block');
        let topicId;
        try { topicId = decodeURIComponent(url.hash.slice(1)); } catch (_) { topicId = ''; }
        let landing = Boolean(resume || block), timer = 0;
        function readingLine() {
            const bar = document.querySelector('.note-reader-controls')?.getBoundingClientRect();
            return Math.max(32, bar && bar.top < 90 ? bar.bottom + 16 : 64);
        }
        function save() {
            if (landing) return;
            const bounds = main.getBoundingClientRect(), y = readingLine();
            const x = Math.min(innerWidth - 20, Math.max(20, (Math.max(bounds.left, 0) + Math.min(bounds.right, innerWidth)) / 2));
            let element = document.elementsFromPoint(x, y).find(el => el.closest('.topic[id], .content-section[id]'));
            if (!element) element = main.querySelector('.exp-reader-current') || main.querySelector('.topic[id], .content-section[id]');
            const place = address(element);
            if (!place) return;
            const box = element.closest(selector) || element.closest(legacy) || document.getElementById(place.topic);
            const rect = box.getBoundingClientRect();
            place.fraction = Math.max(0, Math.min(1, (y - rect.top) / Math.max(1, rect.height)));
            try { localStorage.setItem(key(page), JSON.stringify(place)); } catch (_) {}
        }
        function schedule() { clearTimeout(timer); timer = setTimeout(save, 230); }
        function restore() {
            if (!landing) return;
            const topic = document.getElementById(topicId);
            if (!topic) { landing = false; return; }
            const id = block || (resume?.topic === topicId && resume.block);
            const target = id && (/^~\d+$/.test(id) ? topic.querySelectorAll(legacy)[Number(id.slice(1))] :
                topic.querySelector('[data-note-block="' + CSS.escape(id) + '"],[data-kc-id="' + CSS.escape(id) + '"]'));
            const node = target || topic;
            window.experimentalReader?.revealElement(node, { updateHash: false });
            if (target) window.AlmanionNoteFilter?.revealMatch(target);
            for (let el = node; el && el !== topic; el = el.parentElement) {
                if (el.tagName === 'DETAILS') el.open = true;
                if (el.matches('.proof-content,.derivation-content')) el.classList.add('show');
            }
            const align = () => {
                if (!landing) return;
                const rect = node.getBoundingClientRect();
                const offset = resume?.topic === topicId && !block ? (Number(resume.fraction) || 0) * rect.height : 0;
                window.scrollBy({ top: rect.top + offset - readingLine(), behavior: 'instant' });
            };
            align();
            requestAnimationFrame(align);
            document.fonts?.ready.then(align);
            const observer = new ResizeObserver(align);
            observer.observe(topic);
            function finish() {
                landing = false; observer.disconnect();
                for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.removeEventListener(event, finish, true);
            }
            for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(event, finish, { capture: true, passive: true });
            setTimeout(finish, 1400);
            if (target && block) target.animate?.([{ outline: '2px solid var(--accent-color)' }, { outline: '2px solid transparent' }], { duration: 1700 });
        }
        if (landing) {
            if (document.readyState === 'complete') requestAnimationFrame(restore);
            else window.addEventListener('load', () => requestAnimationFrame(restore), { once: true });
        }
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('almanion:topic-visible', schedule);
        window.addEventListener('pagehide', () => { clearTimeout(timer); save(); });
        document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    }
    window.AlmanionReading = { address };
    track();
})();
