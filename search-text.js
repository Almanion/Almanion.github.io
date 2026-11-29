(function (root) {
    'use strict';

    const symbols = {
        alpha: 'α', beta: 'β', gamma: 'γ', Gamma: 'Γ', delta: 'δ', Delta: 'Δ',
        epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ',
        nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ',
        varphi: 'φ', chi: 'χ', omega: 'ω', Omega: 'Ω', cdot: '·', times: '×',
        le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
        equiv: '≡', pm: '±', to: '→', rightarrow: '→', Rightarrow: '⇒', iff: '⇔',
        infty: '∞', int: '∫', sum: '∑', prod: '∏', partial: '∂', in: '∈',
        subset: '⊂', cup: '∪', cap: '∩', circ: '°', divby: '⋮', ldots: '…', dots: '…', cdots: '⋯'
    };
    const scripts = { '_': '₀₁₂₃₄₅₆₇₈₉₊₋', '^': '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻' };

    // The same display text is used for live paragraphs and the published index.
    function plainText(value) {
        return String(value || '')
            .replace(/\\(?:begin|end)\{[^}]+\}/g, ' ')
            .replace(/\\(?:left|right|displaystyle|textstyle|limits|boxed)\b/g, '')
            .replace(/\\[()[\]]/g, '')
            .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|overline|vec)\{([^{}]*)\}/g, '$1')
            .replace(/\\(?:dfrac|tfrac|frac)\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
            .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
            .replace(/([_^])(?:\{([\d+-]+)\}|(\d))/g, (_, kind, group, digit) =>
                [...(group || digit)].map(ch => scripts[kind]['0123456789+-'.indexOf(ch)]).join(''))
            .replace(/\\(?:quad|qquad|enspace|hfill)\b|\\[,;:! ]/g, ' ')
            .replace(/\\([a-zA-Z]+)\*?/g, (_, name) => symbols[name] || name)
            .replace(/[{}$]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function mathParts(source) {
        const parts = [];
        const tokens = /\\\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$|\$((?:\\.|[^$\\\n])+?)\$/g;
        let end = 0;
        for (const match of source.matchAll(tokens)) {
            if (match[0] === '\\$') continue;
            if (match.index > end) parts.push({ text: source.slice(end, match.index) });
            parts.push({
                text: match[0], tex: match[1] ?? match[2] ?? match[3] ?? match[4],
                display: match[1] !== undefined || match[3] !== undefined
            });
            end = match.index + match[0].length;
        }
        if (end < source.length) parts.push({ text: source.slice(end) });
        return parts;
    }

    const scriptUrl = root.document?.currentScript?.src || root.location?.href;
    let mathAssets;
    function loadMath() {
        if (mathAssets) return mathAssets;
        const base = new URL('vendor/katex/', scriptUrl);
        function loadAsset(filename, style, directory = base) {
            const tag = document.createElement(style ? 'link' : 'script');
            if (style) tag.rel = 'stylesheet';
            const attribute = style ? 'href' : 'src';
            tag[attribute] = new URL(filename, directory).href;
            return new Promise((resolve, reject) => {
                tag.onload = resolve;
                tag.onerror = () => {
                    tag.remove();
                    if (directory === base && base.protocol === 'file:') {
                        resolve(loadAsset(filename, style, new URL('node_modules/katex/dist/', scriptUrl)));
                    } else reject(new Error('KaTeX asset unavailable'));
                };
                document.head.append(tag);
            });
        }
        const styled = Array.from(document.querySelectorAll('link[rel="stylesheet"][href*="katex.min.css"]')).some(link => link.sheet);
        mathAssets = Promise.all([
            styled || loadAsset('katex.min.css', true),
            window.katex || loadAsset('katex.min.js', false)
        ]).then(() => window.katex).catch(() => { mathAssets = null; return null; });
        return mathAssets;
    }

    const searchText = { plainText, mathParts, loadMath };
    if (typeof module === 'object' && module.exports) module.exports = searchText;
    else root.AlmanionSearchText = searchText;
}(typeof window !== 'undefined' ? window : globalThis));
