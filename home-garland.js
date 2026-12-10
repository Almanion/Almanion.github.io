(function () {
    'use strict';
    const svg = document.querySelector('.home-garland');
    if (!svg) return;
    const drawing = svg.querySelector('.home-garland-strands');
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
        const clasp = add(mount, 'g', { class: 'garland-clasp' });
        add(clasp, 'rect', { x: -2.6, y: -1.65, width: 5.2, height: 3.3, rx: 1.25 });
        add(clasp, 'path', { d: 'm-.9-1.3-.6 2.6m2.8-2.6-.6 2.6' });
    }

    function span(parent, left, right, y1, y2, height, index, narrow, last) {
        const group = add(parent, 'g', { class: 'garland-span' });
        const length = right - left;
        const starAt = index % 2 ? (last ? .58 : .67) : .39;
        // Keep the spacing of the number independent of how wide the final span grows.
        const digitOffset = Math.min(12 / length, .06);
        const ornaments = last
            ? [{ kind: 'six', at: .86 - digitOffset }, { kind: 'seven', at: .86 + digitOffset }]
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
        if (index) {
            add(group, 'path', { class: 'garland-thread', d: 'M' + round(left) + ' 0V' + y1 });
            add(group, 'use', { href: '#garland-crystal', x: round(left), y: y1 });
        }
    }

    function layout() {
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
            span(fragment, start * artWidth, end * artWidth, y1, y2, artHeight, i - 1, narrow, i === pins.length - 1);
        }
        drawing.replaceChildren(fragment);
    }

    if (window.ResizeObserver) new ResizeObserver(layout).observe(svg);
    else {
        layout();
        window.addEventListener('resize', layout);
    }
})();
