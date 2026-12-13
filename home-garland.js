(function () {
    'use strict';
    const svg = document.querySelector('.home-garland');
    if (!svg) return;
    const drawing = svg.querySelector('.home-garland-strands');
    const code = document.querySelector('.home-garland-code');
    const six = code.querySelector('[data-digit="6"]'), seven = code.querySelector('[data-digit="7"]');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const lights = [];
    let armed = false, frame, timer;
    const haloRadius = 21;
    const round = value => Math.round(value * 100) / 100;

    function add(parent, tag, attributes) {
        const node = document.createElementNS(svg.namespaceURI, tag);
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
        parent.append(node);
        return node;
    }

    function pendant(parent, x, y, kind, thread, index) {
        const mount = add(parent, 'g', { class: 'garland-pendant', transform: 'translate(' + round(x) + ' ' + round(y) + ')' });
        const star = kind === 'star';
        const center = thread + (star ? 10 : 9);
        add(mount, 'path', { class: 'garland-thread', d: 'M0 0v' + (thread + 2) });
        if (star) {
            const halo = add(mount, 'circle', { class: 'garland-halo', cy: center, r: haloRadius, fill: 'url(#garland-halo)' });
            halo.style.animationDelay = -3.7 * index + 's';
        }
        add(mount, 'use', { class: 'garland-ornament', href: '#garland-' + kind, y: center });
        const digit = kind === 'six' || kind === 'seven';
        const flare = add(mount, 'g', { class: 'garland-flare', transform: 'translate(0 ' + center + ')' });
        add(flare, 'ellipse', { cy: digit ? 9 : 0, rx: 20, ry: digit ? 25 : 19, fill: 'url(#garland-halo)' });
        if (digit) {
            // Trace the enamel itself. CSS filters on SVG instances are unreliable in WebKit.
            const shape = svg.querySelector('#garland-' + kind);
            const line = add(flare, 'g', {
                transform: shape.getAttribute('transform'), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
            });
            const href = '#garland-' + kind + '-line';
            add(line, 'use', { href, stroke: '#ffac1d', 'stroke-width': 9, opacity: .31 });
            add(line, 'use', { href, stroke: 'var(--garland-rim)', 'stroke-width': 5.9 });
            add(line, 'use', { href, stroke: '#fffbdc', 'stroke-width': 3.8 });
        } else {
            add(flare, 'use', { href: '#garland-' + kind });
        }
        lights.push({ node: flare, x, digit });
        const clasp = add(mount, 'g', { class: 'garland-clasp' });
        add(clasp, 'rect', { x: -2.6, y: -1.65, width: 5.2, height: 3.3, rx: 1.25 });
        add(clasp, 'path', { d: 'm-.9-1.3-.6 2.6m2.8-2.6-.6 2.6' });
    }

    function span(parent, left, right, y1, y2, height, index, narrow, last, scale) {
        const group = add(parent, 'g', { class: 'garland-span' });
        const length = right - left;
        const starAt = index % 2 ? (last ? .58 : .67) : .39;
        // Keep the spacing of the number independent of how wide the final span grows.
        const digitOffset = Math.min(12 / length, .06);
        const midpoint = Math.min(.86, 1 - 24 / (length * scale));
        const ornaments = last
            ? [{ kind: 'six', at: midpoint - digitOffset }, { kind: 'seven', at: midpoint + digitOffset }]
            : [{ kind: 'bauble', at: index % 2 ? .27 : .76 }];
        const ornamentWeight = .078 / ornaments.length;
        const starThread = narrow ? 3 : 7;
        // Reserve the entire light, including the transparent edge of its halo.
        const lowestWire = height - (starThread + 10 + haloRadius) - 3;
        const sag = Math.min(height * (index === 1 && !narrow ? .25 : .42), lowestWire - Math.max(y1, y2));
        function loadAt(t, at) { return Math.min(t / at, (1 - t) / (1 - at)); }
        function wireY(t) {
            let curve = .89 * 4 * t * (1 - t) + .032 * loadAt(t, starAt);
            for (const { at } of ornaments) curve += ornamentWeight * loadAt(t, at);
            return y1 + (y2 - y1) * t + sag * curve;
        }
        let core = 'M' + round(left) + ' ' + y1, violet = core, silver = core;
        let x = left, twist = 1.75;
        while (x < right) {
            const fromPin = Math.min(x - left, right - x);
            const next = Math.min(right, x + 3.4 + 3.4 * Math.min(1, fromPin / 42));
            const mid = (x + next) / 2, midY = wireY((mid - left) / length);
            const end = ' ' + round(next) + ' ' + round(wireY((next - left) / length));
            core += 'L' + end;
            violet += 'Q' + round(mid) + ' ' + round(midY - twist) + end;
            silver += 'Q' + round(mid) + ' ' + round(midY + twist) + end;
            twist = -twist;
            x = next;
        }
        add(group, 'path', { class: 'garland-core', d: core });
        add(group, 'path', { class: 'garland-fibre garland-violet', d: violet });
        add(group, 'path', { class: 'garland-fibre garland-silver', d: silver });
        pendant(group, left + length * starAt, wireY(starAt), 'star', starThread, index);
        // Separate hangers follow the sloping wire but hold the digits on one baseline.
        const ornamentTop = Math.max(...ornaments.map(({ at }) => wireY(at))) + (narrow ? 3 : 5);
        for (const { kind, at } of ornaments) {
            const y = wireY(at);
            pendant(group, left + length * at, y, kind, ornamentTop - y, index);
        }
        if (last) {
            // The two touch targets meet halfway between digits, inside the garland band.
            code.style.left = round((left + length * midpoint) * scale) + 'px';
            code.style.bottom = Math.max(0, (height - ornamentTop - 18) * scale - 22) + 'px';
            code.hidden = false;
        }
        if (index) {
            add(group, 'path', { class: 'garland-thread', d: 'M' + round(left) + ' 0V' + y1 });
            const node = add(group, 'use', { href: '#garland-crystal', x: round(left), y: y1 });
            lights.push({ node, x: left });
        }
    }

    function reset() {
        armed = false;
        stopLight();
    }

    function stopLight() {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        svg.querySelector('.garland-wave')?.remove();
        for (const { node } of lights) node.classList.remove('garland-bright');
    }

    function celebrate() {
        stopLight();
        const still = reduced.matches || document.body.classList.contains('animations-off');
        const wave = add(svg, 'g', {
            class: 'garland-wave', fill: 'none', 'stroke-linejoin': 'round', 'stroke-width': 3,
            stroke: still ? '#ffc44c' : 'url(#garland-gold-wave)'
        });
        // Follow the existing wire through every pin, without moving the strands.
        const wire = add(wave, 'path', {
            id: 'garland-trace',
            d: [...drawing.querySelectorAll('.garland-core')].map(path => path.getAttribute('d')).join(' ')
        });
        for (const [size, opacity] of [[5, .28], [8, .15], [12, .08], [17, .04]]) {
            add(wave, 'use', { href: '#garland-trace', 'stroke-width': size, opacity });
        }
        for (const { node, digit } of lights) {
            if (still || digit) node.classList.add('garland-bright');
        }
        if (still) {
            timer = setTimeout(stopLight, 750);
            return;
        }

        const gradient = svg.querySelector('#garland-gold-wave');
        const spark = add(wave, 'g', { class: 'garland-spark', stroke: 'none' });
        add(spark, 'circle', { r: 17, fill: 'url(#garland-halo)' });
        add(spark, 'path', { d: 'M0-6Q.7-.7 7 0 .7.7 0 6-.7.7-7 0-.7-.7 0-6Z', fill: '#fffce1' });
        const width = svg.viewBox.baseVal.width, length = wire.getTotalLength();
        const travel = Math.min(1550, 820 + svg.clientWidth * .32);
        const start = performance.now();
        function sweep(now) {
            const progress = Math.max(0, now - start) / travel;
            if (progress >= 1.24 || document.body.classList.contains('animations-off')) {
                stopLight();
                return;
            }
            const point = wire.getPointAtLength(length * Math.max(0, 1 - progress));
            const x = progress < 1 ? point.x : width * (1 - progress);
            spark.setAttribute('transform', 'translate(' + x + ' ' + point.y + ')');
            gradient.setAttribute('gradientTransform', 'translate(' + x + ') scale(' + width * .24 + ' 1)');
            for (const light of lights) {
                const distance = (light.x - x) / width;
                const lit = light.digit ? progress < .63 : distance >= -.025 && distance < .125;
                light.node.classList.toggle('garland-bright', lit);
            }
            frame = requestAnimationFrame(sweep);
        }
        sweep(start);
    }

    // Native clicks cover taps, mouse and keyboard. Any intervening click breaks the pair.
    document.addEventListener('click', event => {
        if (armed && event.target === seven) celebrate();
        armed = event.target === six;
    }, true);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') armed = false; });
    document.addEventListener('visibilitychange', reset);
    reduced.addEventListener('change', reset);

    function layout() {
        reset();
        lights.length = 0;
        const { width, height } = svg.getBoundingClientRect();
        if (!width || !height) return;
        const scale = Math.min(1, height / 68);
        const artWidth = width / scale, artHeight = height / scale;
        svg.setAttribute('viewBox', '0 0 ' + artWidth + ' ' + artHeight);
        const narrow = width <= 600;
        const pins = narrow ? [[0, 6], [.54, 8], [1, 5]] : [[0, 8], [.26, 6], [.68, 9], [1, 7]];
        const fragment = document.createDocumentFragment();
        for (let i = 1; i < pins.length; i++) {
            const [start, y1] = pins[i - 1], [end, y2] = pins[i];
            span(fragment, start * artWidth, end * artWidth, y1, y2, artHeight, i - 1, narrow, i === pins.length - 1, scale);
        }
        drawing.replaceChildren(fragment);
    }

    if (window.ResizeObserver) new ResizeObserver(layout).observe(svg);
    else {
        layout();
        window.addEventListener('resize', layout);
    }
})();

// The tower shows local civil time even when decorative motion is disabled.
(function () {
    'use strict';
    const hour = document.getElementById('homeClockHour');
    const minute = document.getElementById('homeClockMinute');
    if (!hour || !minute) return;

    let timer;
    function syncClock() {
        clearTimeout(timer);
        if (document.hidden) return;
        const now = new Date();
        const minutes = now.getMinutes();
        hour.setAttribute('transform', 'rotate(' + ((now.getHours() % 12) * 30 + minutes / 2) + ')');
        minute.setAttribute('transform', 'rotate(' + minutes * 6 + ')');
        timer = setTimeout(syncClock, 60000 - now.getTime() % 60000);
    }

    document.addEventListener('visibilitychange', syncClock);
    window.addEventListener('pageshow', syncClock);
    syncClock();
})();
