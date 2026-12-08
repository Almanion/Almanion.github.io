(function (root) {
    'use strict';

    const symbols = {
        alpha: 'α', beta: 'β', gamma: 'γ', Gamma: 'Γ', delta: 'δ', Delta: 'Δ',
        epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ',
        nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ',
        varphi: 'φ', chi: 'χ', omega: 'ω', Omega: 'Ω', cdot: '·', times: '×',
        le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
        equiv: '≡', pm: '±', to: '→', rightarrow: '→', Rightarrow: '⇒', iff: '⇔',
        Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Phi: 'Φ', psi: 'ψ', Psi: 'Ψ', xi: 'ξ', zeta: 'ζ', kappa: 'κ',
        hbar: 'ℏ', nabla: '∇', propto: '∝', sim: '∼', leftrightarrow: '↔', leftarrow: '←',
        infty: '∞', int: '∫', sum: '∑', prod: '∏', partial: '∂', in: '∈',
        subset: '⊂', cup: '∪', cap: '∩', circ: '°', divby: '⋮', ldots: '…', dots: '…', cdots: '⋯'
    };
    const scripts = { '_': '₀₁₂₃₄₅₆₇₈₉₊₋', '^': '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻' };
    const greekNames = new RegExp('(?<![\\\\\\p{L}])(' +
        Object.keys(symbols).filter(name => /^\p{Script=Greek}$/u.test(symbols[name])).join('|') + ')(?!\\p{L})', 'gu');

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

    // Keep operators, letter case and powers. Flatten presentation commands, not the
    // grouping of a fraction: a/(b+c) and a/b+c must have different search keys.
    function formulaKey(value) {
        const source = String(value).trim()
            .replace(/\\(?:begin|end)\{[\w*]+\}/g, '')
            .replace(/\\[()[\]]|\$|&/g, '')
            .replace(/[₀-₉₊₋]+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/gu, run => {
                const kind = scripts['_'].includes(run[0]) ? '_' : '^';
                return kind + '{' + [...run].map(c => '0123456789+-'[scripts[kind].indexOf(c)]).join('') + '}';
            })
            .normalize('NFKC').replace(/[−–]/g, '-').replace(/µ/g, 'μ')
            .replace(greekNames, name => symbols[name])
            .replace(/<=>/g, '⇔').replace(/<->/g, '↔').replace(/=>/g, '⇒').replace(/->/g, '→')
            .replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');
        if (source.length > 4096) return '';
        let pos = 0, tooDeep = false;
        const command = /[a-zA-Z]+|./gy;
        const signedNumber = /[+-]?\d+/y;
        function argument(depth) {
            while (/\s/.test(source.charAt(pos)) && pos < source.length) pos++;
            return pos < source.length ? atom(depth) : '';
        }
        function atom(depth) {
            if (depth > 48) {
                tooDeep = true;
                pos = source.length;
                return '';
            }
            const ch = source[pos++];
            if (ch === '{' || ch === '(') {
                const closing = ch === '{' ? '}' : ')';
                let content = '';
                while (pos < source.length && source[pos] !== closing) content += atom(depth + 1);
                const complete = source[pos] === closing;
                if (complete) pos++;
                return ch === '(' ? '(' + content + (complete ? ')' : '') : content;
            }
            if (ch === '^' || ch === '_') {
                while (pos < source.length && /\s/.test(source[pos])) pos++;
                signedNumber.lastIndex = pos;
                const digits = signedNumber.exec(source);
                if (digits) {
                    pos = signedNumber.lastIndex;
                    return ch + digits[0];
                }
                let arg = argument(depth + 1);
                if (arg.startsWith('(') && arg.endsWith(')')) arg = arg.slice(1, -1);
                return ch + (/^[+-]?\d+[+-]?$|^[\p{L}\d]+$/u.test(arg) ? arg : '(' + arg + ')');
            }
            if (ch !== '\\') return ch.trim();
            command.lastIndex = pos;
            const name = command.exec(source)?.[0] || '';
            pos = command.lastIndex || pos;
            if (/^(?:frac|dfrac|tfrac)$/.test(name)) {
                const numerator = argument(depth + 1), denominator = argument(depth + 1);
                const top = /[+=/]|[^^]-/.test(numerator) ? '(' + numerator + ')' : numerator;
                const simple = /^(?:\p{L}(?:_[\p{L}\d]+)?|\d+(?:[.,]\d+)?)(?:\^[+-]?[\p{L}\d]+)?$/u;
                return top + '/' + (simple.test(denominator) ? denominator : '(' + denominator + ')');
            }
            if (name === 'sqrt') return '√(' + argument(depth + 1) + ')';
            if (/^(?:boxed|text|textnormal|mathrm|mathbf|mathit|operatorname|vec)$/.test(name)) return argument(depth + 1);
            if (/^x(?:right|left)arrow$/.test(name)) {
                argument(depth + 1);
                return name === 'xrightarrow' ? '→' : '←';
            }
            if (/^(?:left|right|displaystyle|textstyle|quad|qquad|enspace|limits|[,;:! ])$/.test(name)) return '';
            return symbols[name] || name;
        }
        let key = '';
        while (pos < source.length) key += atom(0);
        if (tooDeep) return '';
        return key.replace(/_(?=\d)/g, '').replace(/sqrt\(/g, '√(')
            .replace(/√(\d+(?:[.,]\d+)?|\p{L})/gu, '√($1)')
            .replace(/(?:ctg|tg)(?=[(\p{L}\d^])/gu, name => name === 'tg' ? 'tan' : 'cot')
            .replace(/(sin|cos|tan|cot|ln|log)(\^[+-]?\d+)?\((\p{L}|\d+(?:[.,]\d+)?)\)/gu, '$1$2$3')
            .replace(/[·⋅×*]/g, (c, i, s) => /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') ? '*' : '')
            .replace(/(\d),(?=\d)/g, '$1.').replace(/[.,;:]+$/, '');
    }

    const chemicalNotation = /^(?:[A-Z][a-z]?\d*)+$/;
    const mathNotation = /[=<>≈≤≥≠±+^_/*√∑∫→×·α-ωΑ-Ω₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]|\\[A-Za-z]+|[a-z][A-Z(]|\b[a-z]\d|\b(?:sin|cos|tan|cot|tg|ctg|ln|log)\s+(?=[\p{L}\d])|[A-Za-z\d)]\s*-\s*[A-Za-z\d(]/u;

    function formulaQuery(value) {
        const text = value.trim();
        if (!text || text.length > 512) return null;
        const delimited = mathParts(text).find(part => part.tex !== undefined);
        const expression = delimited?.tex ?? text.replace(/^(?:[а-яё]{2,}\s+)+|(?:\s+[а-яё]{2,})+$/giu, '');
        const chemical = chemicalNotation.test(expression) && expression.length >= 2;
        const namedSymbol = Object.hasOwn(symbols, expression) && /^\p{Script=Greek}$/u.test(symbols[expression]);
        if (!delimited && !chemical && !namedSymbol && (!mathNotation.test(expression) || !/[A-Za-zα-ωΑ-Ω\d∑∫∞]/u.test(expression))) return null;
        const key = formulaKey(expression);
        if (!key || !/[\p{L}\d∑∫∞]/u.test(key)) return null;
        const keys = [key];
        // Both n and ν denote amount of substance in this particular equation.
        // Elsewhere n can denote a different quantity, such as number density.
        if (/^pv=(?:nu|n|ν)rt$/i.test(key)) keys.push('pV=νRT', 'pV=nRT');
        if (/^(?:nu|n|ν)rt=pv$/i.test(key)) keys.push('νRT=pV', 'nRT=pV');
        for (const candidate of [...keys]) {
            const sides = candidate.split('=');
            if (sides.length === 2 && sides.every(Boolean)) keys.push(sides[1] + '=' + sides[0]);
        }
        const words = text.replace(delimited?.text || expression, ' ')
            .replace(/(?<!\p{L})(?:формула|уравнение)(?!\p{L})/giu, '').trim();
        const lowercaseCompound = /^[a-z][a-z\d]*$/.test(key) && /\d/.test(key);
        return { keys: [...new Set(keys)], words, lowercaseCompound };
    }

    function formulaRows(tex) {
        if (!/\\begin\{(?:aligned|align\*?|gathered)\}/.test(tex)) return [tex.trim()];
        return tex.replace(/\\(?:begin|end)\{(?:aligned|align\*?|gathered)\}/g, '')
            .split(/\\\\(?:\[[^\]]*\])?/).map(row => row.replace(/&/g, '').trim()).filter(Boolean);
    }

    // Older diagrams and figure captions use Unicode or keyboard notation directly.
    // Retain offsets so the result can highlight exactly the same expression on the page.
    function writtenFormulas(text) {
        const spans = /(?<![\p{L}\d])[\p{Script=Latin}\p{Script=Greek}\d][\p{Script=Latin}\p{Script=Greek}\d₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻_()]*(?:\s*(?:->|[=+×·⋅*/^<>≈≤≥≠±→−-])\s*[\p{Script=Latin}\p{Script=Greek}\d(][\p{Script=Latin}\p{Script=Greek}\d₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻_()]*)*/gu;
        return Array.from(text.matchAll(spans)).filter(([s]) =>
            s.length > 1 && (mathNotation.test(s) || chemicalNotation.test(s)));
    }

    function formulaScore(key, query) {
        if (!key) return 0;
        // A lowercase keyboard query like h2so4 can still find the printed compound.
        // An explicitly capitalized Co or CO always keeps its original meaning.
        let best = query.lowercaseCompound && chemicalNotation.test(key) && key.toLowerCase() === query.keys[0] ? 90 : 0;
        query.keys.forEach((needle, index) => {
            if (key === needle) best = Math.max(best, 100 - index);
            else {
                for (let at = key.indexOf(needle); at >= 0; at = key.indexOf(needle, at + 1)) {
                    if (/\d$/.test(needle) && /\d/.test(key.charAt(at + needle.length))) continue;
                    best = Math.max(best, 45 + 35 * needle.length / key.length - index);
                    break;
                }
            }
        });
        return best;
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

    const searchText = { plainText, mathParts, formulaKey, formulaRows, writtenFormulas, formulaQuery, formulaScore, loadMath };
    if (typeof module === 'object' && module.exports) module.exports = searchText;
    else root.AlmanionSearchText = searchText;
}(typeof window !== 'undefined' ? window : globalThis));
