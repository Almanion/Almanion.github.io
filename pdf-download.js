/* Client-only A4 exporter. Text and math remain vectors; no screenshots,
 * printer preferences or uploads. Only block stripes keep their theme accent;
 * text stays dark and backgrounds stay white. */
(function () {
    'use strict';
    const WIDTH = 595.28 - 2 * 39.69; // A4, 14 mm side margins (points).
    // A landscape A5 handout on the upper half of portrait A4. Reserving the
    // lower half also keeps every continuation page within the same footprint.
    const HANDOUT = { width: 595.28 - 2 * 22.68, height: 841.89 / 2 - 2 * 22.68,
        half: 841.89 / 2, inset: 22.68 };
    const INK = '#17191d';
    const NOTE_FONT_SIZE = 11;
    const figureFit = width => [width * .85, 350];
    const BLOCKS = '.definition-box,.formula-box,.remark-box,.reminder-box,.experiment-box,.derivation-box,.theorem-box,.lemma-box,.example-box,.statement-box,.corollary-box,.proof-box,.exercise-box,.properties-box,.system-box,.english-word-card';
    const LABELS = { definition: 'Определение', formula: 'Формула', remark: 'Замечание', reminder: 'Напоминание', experiment: 'Опыт', derivation: 'Вывод', theorem: 'Теорема', lemma: 'Лемма', example: 'Пример', statement: 'Утверждение', corollary: 'Следствие', proof: 'Доказательство', exercise: 'Задача', properties: 'Свойства', system: 'Система' };
    let ready;
    let serifReady;
    const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const load = src => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('Не удалось загрузить PDF-модуль. Проверьте соединение.')); };
        document.head.appendChild(script);
    });

    function dependencies() {
        if (!ready) ready = (async () => {
            window.MathJax = { startup: { typeset: false }, svg: { fontCache: 'none' }, tex: { packages: ['base', 'ams', 'newcommand', 'noundefined', 'textmacros'] } };
            const fonts = {};
            const fontFiles = [
                ['NotoSans-Regular.ttf', '400', 'normal'], ['NotoSans-Bold.ttf', '700', 'normal'],
                ['NotoSans-Italic.ttf', '400', 'italic'], ['NotoSans-BoldItalic.ttf', '700', 'italic'],
                ['KaTeX_Main-Regular.ttf', '400', 'normal', 'AlmanionPDFSymbols', 'vendor/katex/fonts/']
            ];
            async function loadFont([file, weight, style, family = 'AlmanionPDF', directory = 'vendor/pdf/']) {
                const response = await fetch(directory + file);
                if (!response.ok) throw new Error('Не удалось загрузить печатный шрифт.');
                const buffer = await response.arrayBuffer();
                const bytes = new Uint8Array(buffer);
                let binary = '';
                for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
                fonts[file] = btoa(binary);
                const font = new FontFace(family, buffer, { weight, style });
                document.fonts.add(await font.load());
            }
            await Promise.all([
                load('pdf-pagination.js?v=20261217-2'),
                load('pdf-block-frames.js?v=20261016-2'),
                load('vendor/pdf/pdfmake.min.js'),
                load('vendor/pdf/tex-svg.js').then(() => MathJax.startup.promise),
                ...fontFiles.map(loadFont)
            ]);
            pdfMake.addVirtualFileSystem(fonts);
            pdfMake.fonts = {
                NotoSans: { normal: 'NotoSans-Regular.ttf', bold: 'NotoSans-Bold.ttf', italics: 'NotoSans-Italic.ttf', bolditalics: 'NotoSans-BoldItalic.ttf' },
                AlmanionPDFSymbols: { normal: 'KaTeX_Main-Regular.ttf', bold: 'KaTeX_Main-Regular.ttf', italics: 'KaTeX_Main-Regular.ttf', bolditalics: 'KaTeX_Main-Regular.ttf' }
            };
        })().catch(error => { ready = null; throw error; });
        return ready;
    }

    // Loaded only for problem handouts, not for ordinary note exports.
    function serifDependencies() {
        if (!serifReady) serifReady = (async () => {
            const fonts = {};
            await Promise.all([
                ['cmunrm.otf', '400', 'normal'], ['cmunbx.otf', '700', 'normal'],
                ['cmunti.otf', '400', 'italic'], ['cmunbi.otf', '700', 'italic']
            ].map(async ([file, weight, style]) => {
                const response = await fetch('vendor/pdf/' + file);
                if (!response.ok) throw new Error('Не удалось загрузить печатный шрифт.');
                const buffer = await response.arrayBuffer(), bytes = new Uint8Array(buffer);
                let binary = '';
                for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
                fonts[file] = btoa(binary);
                document.fonts.add(await new FontFace('AlmanionHandout', buffer, { weight, style }).load());
            }));
            pdfMake.addVirtualFileSystem(fonts);
            pdfMake.fonts.CMUSerif = { normal: 'cmunrm.otf', bold: 'cmunbx.otf', italics: 'cmunti.otf', bolditalics: 'cmunbi.otf' };
        })().catch(error => { serifReady = null; throw error; });
        return serifReady;
    }

    function restoreMath(root) {
        root.querySelectorAll('.katex').forEach(node => {
            const tex = node.querySelector('annotation[encoding="application/x-tex"]');
            if (!tex) return;
            const outer = node.closest('.katex-display') || node;
            const raw = document.createElement('span');
            raw.textContent = (outer.matches('.katex-display') ? '\\[' : '\\(') + tex.textContent + (outer.matches('.katex-display') ? '\\]' : '\\)');
            outer.replaceWith(raw);
        });
    }

    async function replaceMath(root, measure) {
        const sumLimits = measure.pdfSumLimits === true;
        const symbols = measure.pdfSymbols || (measure.pdfSymbols = new Map());
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const node of nodes) {
            if (node.parentElement.closest('svg, script, style, code, pre')) continue;
            const pattern = /\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|\\\(([\s\S]*?)\\\)|\$([^$\n]+)\$/g;
            let match, cursor = 0;
            const fragment = document.createDocumentFragment();
            while ((match = pattern.exec(node.textContent))) {
                fragment.append(document.createTextNode(node.textContent.slice(cursor, match.index)));
                const display = match[1] !== undefined || match[2] !== undefined;
                const source = match[1] ?? match[2] ?? match[3] ?? match[4];
                // Handout sums use limits above/below even in inline formulas.
                // Keep source conditions and explicitly chosen TeX styles intact.
                const tex = sumLimits ? source.replace(/\\sum(?![A-Za-z])(?!\s*\\(?:no)?limits(?![A-Za-z]))/g, '\\sum\\limits') : source;
                // Repeated variables and short expressions are common in prose.
                // Keep commands, labels and user-defined macros out of the cache.
                const cacheable = !display && /^[\p{L}\d +*=.,^_{}()/-]{1,48}$/u.test(tex);
                let svg = cacheable && symbols.get(tex);
                if (!svg) {
                    const math = await MathJax.tex2svgPromise(tex, { display });
                    if (math.querySelector('[data-mml-node="merror"]')) throw new Error('Не удалось оформить одну из формул. Экспорт остановлен, чтобы не потерять её.');
                    svg = math.querySelector('svg');
                    if (cacheable && symbols.size < 128) symbols.set(tex, svg);
                }
                const span = document.createElement('span');
                span.className = display ? 'pdf-math display' : 'pdf-math';
                span.append(cacheable ? svg.cloneNode(true) : svg);
                fragment.append(span);
                cursor = pattern.lastIndex;
            }
            if (cursor) {
                fragment.append(document.createTextNode(node.textContent.slice(cursor)));
                node.replaceWith(fragment);
            }
        }
    }

    // Lay out mixed text and inline math with the browser, then describe only
    // glyphs and SVG paths to pdfmake. This retains Cyrillic/selectable text and
    // mathematical fractions without flattening a page into a bitmap.
    function textBaseline(style, measure) {
        const key = style.font;
        const cache = measure.pdfBaselines || (measure.pdfBaselines = new Map());
        if (cache.has(key)) return cache.get(key);
        const probe = document.createElement('span'), anchor = document.createElement('span');
        probe.style.cssText = 'position:absolute;white-space:nowrap;text-indent:0;font:' + key;
        const text = document.createTextNode('Hg');
        anchor.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        probe.append(text, anchor); measure.append(probe);
        const range = document.createRange(); range.selectNodeContents(text);
        const offset = anchor.getBoundingClientRect().top - range.getBoundingClientRect().top;
        probe.remove(); cache.set(key, offset);
        return offset;
    }

    async function paragraph(nodes, width, measure) {
        if (!nodes.some(node => node.textContent.trim() || node.nodeType === 1 && node.matches('svg,.katex'))) return [];
        const element = document.createElement('div');
        element.className = 'paragraph';
        element.style.width = width * 4 / 3 + 'px';
        nodes.forEach(node => element.append(node.cloneNode(true)));
        // A collapsed leading space next to a bold/italic inline can have a
        // zero-width Range in Chromium. Keep one real space at that boundary.
        const spaces = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (spaces.nextNode()) {
            const node = spaces.currentNode;
            if (node.parentElement.closest('svg,script,style,code,pre')) continue;
            if (/^\s/.test(node.textContent) && /\S$/.test(node.previousSibling?.textContent || '')) node.textContent = node.textContent.replace(/^\s+/, '\u00a0');
            if (/\s$/.test(node.textContent) && /^\S/.test(node.nextSibling?.textContent || '')) node.textContent = node.textContent.replace(/\s+$/, '\u00a0');
        }
        // Build the subtree offscreen and attach it only once it is ready to measure.
        await replaceMath(element, measure);
        measure.append(element);
        const origin = element.getBoundingClientRect();
        const parts = [];
        const range = document.createRange();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.parentElement.closest('svg')) continue;
            const style = getComputedStyle(node.parentElement);
            const baseline = measure.pdfExactBaseline ? textBaseline(style, measure) : parseFloat(style.fontSize) * .93;
            let run = null;
            for (let offset = 0; offset < node.length;) {
                const char = String.fromCodePoint(node.textContent.codePointAt(offset));
                range.setStart(node, offset); range.setEnd(node, offset + char.length);
                offset += char.length;
                const rect = range.getBoundingClientRect();
                if (!rect.width || !rect.height) continue;
                const x = rect.left - origin.left, y = rect.top - origin.top;
                // Justification changes spaces, not glyph widths. Keep words
                // separate so SVG textLength cannot stretch an entire line.
                if (measure.pdfExactBaseline && /\s/.test(char)) { run = null; continue; }
                // SVG-to-PDF trims whitespace at a text leaf's edges. Place
                // the first glyph after its space instead of relying on it.
                if ((!run || Math.abs(run.y - y) >= 1) && /\s/.test(char)) continue;
                if (run && Math.abs(run.y - y) < 1) { run.text += char; if (!/\s/.test(char)) run.right = rect.right - origin.left; }
                else {
                    run = { x, y, baseline, right: rect.right - origin.left, height: rect.height, text: char, weight: style.fontWeight, italic: style.fontStyle, size: parseFloat(style.fontSize) };
                    parts.push(run);
                }
            }
        }
        element.querySelectorAll('.pdf-math > svg').forEach(svg => {
            const rect = svg.getBoundingClientRect();
            const copy = svg.cloneNode(true);
            copy.setAttribute('width', rect.width); copy.setAttribute('height', rect.height);
            copy.style.cssText = '';
            parts.push({ x: rect.left - origin.left, y: rect.top - origin.top, height: rect.height,
                svg: new XMLSerializer().serializeToString(copy).replace(/currentColor/g, INK) });
        });
        element.remove();
        if (!parts.length) return [];
        parts.sort((a, b) => a.y - b.y || a.x - b.x);
        const rows = [];
        parts.forEach(part => {
            let row = rows[rows.length - 1];
            if (!row || part.y >= row.bottom - 1) rows.push(row = { top: part.y, bottom: part.y + part.height, parts: [] });
            row.bottom = Math.max(row.bottom, part.y + part.height);
            row.parts.push(part);
        });
        const result = [];
        const chunkLines = measure.pdfChunkLines || 4;
        for (let i = 0; i < rows.length; i += chunkLines) {
            const chunk = rows.slice(i, i + chunkLines), top = chunk[0].top, height = chunk[chunk.length - 1].bottom - top + 3;
            const body = chunk.flatMap(row => row.parts).map(part => part.svg
                ? '<g transform="translate(' + part.x + ',' + (part.y - top) + ')">' + part.svg + '</g>'
                : '<text x="' + part.x + '" y="' + (part.y - top + part.baseline) + '" textLength="' + (part.right - part.x) + '" lengthAdjust="spacingAndGlyphs" font-family="' + (measure.pdfFont || 'NotoSans') + '" font-size="' + part.size + '" font-weight="' + part.weight + '" font-style="' + part.italic + '" xml:space="preserve">' + escape(part.text.trimEnd().replace(/ /g, '\u00a0')) + '</text>').join('');
            result.push({ svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width * 4 / 3 + ' ' + height + '" width="' + width * 4 / 3 + '" height="' + height + '" fill="' + INK + '">' + body + '</svg>', width, margin: [0, 0, 0, i + chunkLines >= rows.length ? 5 : 0] });
        }
        return result;
    }

    function svgFigure(svg, width) {
        const viewBox = svg.getAttribute('viewBox');
        if (viewBox) {
            const box = viewBox.trim().split(/[\s,]+/).map(Number);
            if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) {
                throw new Error('У одной из схем некорректные размеры. Исправьте её перед экспортом.');
            }
        }
        const copy = svg.cloneNode(true);
        copy.querySelectorAll('script,foreignObject').forEach(node => node.remove());
        // Noto Sans covers our prose, but not these mathematical glyphs. The
        // site's already bundled KaTeX font keeps SVG labels selectable too.
        const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
        const labels = [];
        while (walker.nextNode()) if (walker.currentNode.parentElement.closest('text')) labels.push(walker.currentNode);
        for (const node of labels) {
            if (!/[−→←↔≤≥≈∈∞]/u.test(node.textContent)) continue;
            const fragment = document.createDocumentFragment();
            for (const text of node.textContent.split(/([−→←↔≤≥≈∈∞])/u)) {
                if (!text) continue;
                if (/^[−→←↔≤≥≈∈∞]$/u.test(text)) {
                    const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
                    span.style.fontFamily = 'AlmanionPDFSymbols'; span.textContent = text; fragment.append(span);
                } else fragment.append(document.createTextNode(text));
            }
            node.replaceWith(fragment);
        }
        return { svg: new XMLSerializer().serializeToString(copy).replace(/currentColor/g, INK), fit: figureFit(width), alignment: 'center', margin: [0, 6, 0, 6] };
    }

    // Snapshot sources before detaching the reader DOM. currentSrc and baseURI
    // are otherwise lost, and offscreen lazy pictures may not have loaded yet.
    function imageSources(image) {
        const candidates = [];
        const add = value => {
            if (!value) return;
            const url = new URL(value, image.baseURI || location.href);
            if (['http:', 'https:', 'data:', 'blob:'].includes(url.protocol) && !candidates.includes(url.href)) candidates.push(url.href);
        };
        const srcset = value => {
            // URLs can contain commas (notably data: images); descriptors and
            // separating whitespace are different from commas inside a URL.
            const entries = [];
            const pattern = /([^\s]+)(?:\s+(\d+(?:\.\d+)?)[wx])?\s*(?:,|$)/g;
            let match;
            while ((match = pattern.exec(value || ''))) entries.push({ url: match[1].replace(/,+$/, ''), size: Number(match[2]) || 1 });
            entries.sort((a, b) => b.size - a.size).forEach(entry => add(entry.url));
        };
        add(image.getAttribute('data-src'));
        add(image.currentSrc);
        if (image.parentElement?.tagName === 'PICTURE') for (const source of image.parentElement.children) {
            if (source.tagName !== 'SOURCE' || source.media && !matchMedia(source.media).matches) continue;
            if (source.type && !/^image\/(png|jpeg|webp|avif|gif|svg\+xml)$/i.test(source.type)) continue;
            srcset(source.srcset);
        }
        srcset(image.getAttribute('data-srcset') || image.srcset);
        add(image.getAttribute('src'));
        return candidates;
    }

    async function illustration(sources, label, width) {
        let response, url;
        for (const source of sources) {
            try {
                const result = await fetch(source, { signal: AbortSignal.timeout(20000) });
                if (result.ok) { response = result; url = new URL(source); break; }
            } catch (_) { /* Try a picture's fallback after a failed source. */ }
        }
        if (!response) throw new Error('Не удалось загрузить иллюстрацию: ' + label);
        const blob = await response.blob();
        if (/svg/.test(blob.type) || /\.svg(?:$|\?)/i.test(url.href)) {
            const source = await blob.text();
            const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
            if (svg.tagName !== 'svg') throw new Error('Некорректная SVG-иллюстрация');
            svg.querySelectorAll('script, foreignObject').forEach(node => node.remove());
            return svgFigure(svg, width);
        }
        if (!/image\/jpeg/.test(blob.type)) {
            // PNG colour-key transparency (including old grayscale diagrams)
            // is not reliably handled by PDFKit. Composite losslessly on white
            // paper in the browser, rather than printing grey/white artifacts.
            const bitmap = await createImageBitmap(blob);
            const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext('2d');
            context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0); bitmap.close();
            return { image: canvas.toDataURL('image/png'), fit: figureFit(width), alignment: 'center', margin: [0, 6, 0, 6] };
        }
        const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
        return { image: data, fit: figureFit(width), alignment: 'center', margin: [0, 6, 0, 6] };
    }

    // Reserve the leaf during traversal, then fill it in place. Completion order
    // must not change captions, nesting, frame ownership or page breaks.
    function queueIllustration(image, width, measure) {
        const sources = measure.pdfImages.get(image) || [];
        const key = JSON.stringify([width, sources]);
        if (!measure.pictures.has(key)) {
            const label = image.alt || image.getAttribute('src') || 'не указан адрес';
            measure.pictures.set(key, { sources, label, width, leaves: [] });
        }
        const leaf = { image: true };
        measure.pictures.get(key).leaves.push(leaf);
        return leaf;
    }

    async function fillIllustrations(pictures) {
        const queue = pictures.values();
        async function worker() {
            for (const { sources, label, width, leaves } of queue) {
                const result = await illustration(sources, label, width);
                for (const leaf of leaves) {
                    delete leaf.image; // The selected source may actually be an SVG.
                    Object.assign(leaf, result);
                }
            }
        }
        // Limit simultaneous full-resolution decodes on phones.
        await Promise.all(Array.from({ length: Math.min(4, pictures.size) }, worker));
    }

    async function tableContent(table, width, measure, english, depth, ancestors) {
        const grid = Array.from(table.rows, () => []);
        for (const [rowIndex, row] of Array.from(table.rows).entries()) {
            let column = 0;
            for (const cell of row.cells) {
                while (grid[rowIndex][column]) column++;
                const colSpan = cell.colSpan;
                const groupRows = Array.from(row.parentElement.rows);
                const available = groupRows.length - groupRows.indexOf(row);
                const rowSpan = Math.min(cell.rowSpan || available, available);
                grid[rowIndex][column] = { cell, colSpan, rowSpan };
                for (let y = 0; y < rowSpan; y++) for (let x = 0; x < colSpan; x++) {
                    if (x || y) grid[rowIndex + y][column + x] = {};
                }
                column += colSpan;
            }
        }
        const count = Math.max(0, ...grid.map(row => row.length));
        if (!count) return null;
        const body = [];
        for (const row of grid) {
            const cells = [];
            for (let index = 0; index < count; index++) {
                const entry = row[index];
                cells.push(entry?.cell ? {
                    stack: await children(entry.cell, width * entry.colSpan / count - 12, measure, english, depth, ancestors),
                    colSpan: entry.colSpan, rowSpan: entry.rowSpan
                } : {});
            }
            body.push(cells);
        }
        // Explicit padding keeps the measured text/inner frames at exactly the
        // same width as pdfmake's cells, including colSpan and rowSpan slots.
        return { table: { headerRows: table.tHead?.rows.length || 0, widths: Array(count).fill('*'), body },
            layout: { hLineWidth: () => .5, vLineWidth: () => 0, hLineColor: () => '#cfd3da', paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4 }, margin: [0, 4, 0, 8] };
    }

    async function children(parent, width, measure, english, depth = 0, ancestors = []) {
        const output = [], inline = [];
        const flush = async () => { if (inline.length) output.push(...await paragraph(inline.splice(0), width, measure)); };
        for (const node of parent.childNodes) {
            if (node.nodeType === 1 && node.matches('button,script,style,summary,[hidden],[data-print-exclude],.note-filter-hidden,.note-filter-empty,.inline-edit-btn,.note-edit-btn,.copy-block-btn,.bookmark-btn')) continue;
            if (node.nodeType === 3 || (node.nodeType === 1 && /^(STRONG|B|EM|I|SPAN|A|SUB|SUP|BR)$/.test(node.tagName) && !node.matches(BLOCKS) && !node.querySelector(BLOCKS + ',svg,img,table,figure,p,ul,ol,details'))) { inline.push(node); continue; }
            if (node.nodeType !== 1) continue;
            await flush();
            if (node.matches('h1,h2,h3,h4,h5,h6,.part-title,.topic-title,.subsection-title')) {
                if (depth === 0 && node.textContent.trim()) {
                    const level = node.matches('h1,h2,.part-title') ? 0 : node.matches('h3,.topic-title') ? 1 : 2;
                    output.push(AlmanionPdfPagination.heading(node.textContent, level, measure.pdfHeadings));
                } else output.push({ text: node.textContent.trim(), fontSize: 12, bold: true, margin: [0, 4, 0, 8] });
            } else if (node.matches(BLOCKS)) {
                const frames = window.AlmanionPdfBlockFrames;
                const kind = Object.keys(LABELS).find(key => node.classList.contains(key + '-box'));
                const frame = { id: 'block-' + (++measure.pdfBlockId), width, depth, accent: measure.pdfBlockColors.get(node) };
                const stack = await children(node, width - 2 * frames.style.paddingX, measure, english, depth + 1, ancestors.concat(frame));
                if (kind) stack.unshift({ text: english ? kind[0].toUpperCase() + kind.slice(1) : LABELS[kind], fontSize: 8, color: '#535963', bold: true, margin: [0, 0, 0, 6] });
                const firstBody = stack[1];
                const keepBody = kind && firstBody && (firstBody.unbreakable || !firstBody.table && !firstBody.columns && !firstBody.stack);
                if (stack.length) output.push({
                    // Never keep a whole nested table/list with its heading:
                    // pdfmake treats that row as unbreakable and can silently
                    // discard it when the nested content is longer than a page.
                    table: { widths: ['*'], headerRows: kind ? 1 : 0, keepWithHeaderRows: keepBody ? 1 : 0, body: stack.map((content, index) => [{
                        stack: [...(index === 0 ? [frames.marker(frame, 'start', ancestors)] : []), content, frames.marker(frame, index === stack.length - 1 ? 'end' : 'rowEnd', ancestors)],
                    }]) },
                    layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => frames.style.paddingX, paddingRight: () => frames.style.paddingX, paddingTop: index => index === 0 ? frames.style.paddingY : 0, paddingBottom: (index, table) => index === table.table.body.length - 1 ? frames.style.paddingY : 0 },
                    pdfBlockBox: true, margin: [0, 0, 0, frames.style.gap]
                });
            } else if (node.tagName === 'IMG') output.push(queueIllustration(node, width, measure));
            else if (node.localName === 'svg') output.push(svgFigure(node, width));
            else if (node.matches('ul,ol')) {
                const list = [];
                let ordinal = Number(node.getAttribute('start')) || 1;
                for (const li of node.children) {
                    if (li.tagName !== 'LI') continue;
                    if (li.hasAttribute('value')) ordinal = Number(li.getAttribute('value'));
                    const contents = await children(li, width - 18, measure, english, depth, ancestors);
                    // pdfmake's native list markers only attach to text leaves;
                    // our selectable vector paragraphs are SVG leaves instead.
                    if (contents.length) list.push({ columns: [{ width: 14, text: node.tagName === 'UL' ? '•' : ordinal + '.', margin: [0, 1, 0, 0] }, { width: width - 18, stack: contents }], columnGap: 4 });
                    ordinal++;
                }
                if (list.length) output.push({ stack: list, margin: [0, 3, 0, 6] });
            } else if (node.tagName === 'FIGURE') {
                const figure = await children(node, width, measure, english, depth, ancestors);
                // Keep a picture with the first four caption lines, not with
                // an arbitrarily long caption that could exceed a whole page.
                if (figure.length > 1 && node.firstElementChild?.matches('img,picture,svg') && node.lastElementChild?.tagName === 'FIGCAPTION') {
                    output.push({ stack: figure.slice(0, 2), unbreakable: true }, ...figure.slice(2));
                } else output.push(...figure);
            } else if (node.tagName === 'TABLE') {
                const table = await tableContent(node, width, measure, english, depth, ancestors);
                if (table) output.push(table);
            } else output.push(...await children(node, width, measure, english, depth, ancestors));
        }
        await flush();
        output.forEach((node, index) => {
            // A trailing gap can itself create an empty page, especially just
            // before a subsection's explicit page break or after the final box.
            if (node.pdfBlockBox && (!output[index + 1] || output[index + 1].newSection)) node.margin = [0, 0, 0, 0];
        });
        const owners = ancestors.map(frame => frame.id);
        function tagContent(node) {
            if (node.svg || node.image || node.text !== undefined) node.pdfFrameOwners ??= owners;
            if (node.svg || node.image) node.pdfContentId ??= 'content-' + (++measure.pdfLeafCount);
            for (const child of node.stack || []) tagContent(child);
            for (const child of node.columns || []) tagContent(child);
            for (const row of node.table?.body || []) for (const cell of row) tagContent(cell);
        }
        output.forEach(tagContent);
        return output;
    }

    async function generate(items, title, options = {}) {
        await dependencies();
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;';
        host.inert = true;
        document.body.append(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = ':host{color:#17191d} .paragraph{font:' + NOTE_FONT_SIZE * 4 / 3 + 'px/1.35 AlmanionPDF,Roboto,sans-serif;white-space:normal;overflow-wrap:anywhere} strong,b{font-weight:700} em,i{font-style:italic} .pdf-math{display:inline-block;vertical-align:middle;line-height:0;margin-inline:.16em}.pdf-math.display{display:block;text-align:center;margin:10px 0}.pdf-math svg{max-width:100%;height:auto}';
        shadow.append(style);
        const measure = document.createElement('div');
        measure.pdfBlockId = 0;
        measure.pdfLeafCount = 0;
        measure.pdfHeadings = [];
        measure.pdfImages = new WeakMap();
        measure.pdfBlockColors = new WeakMap();
        measure.pictures = new Map();
        shadow.append(measure);
        try {
            const content = [];
            let previousGroup = null;
            for (const item of items) {
                const clone = item.element.cloneNode(true);
                const originalBlocks = Array.from(item.element.querySelectorAll(BLOCKS));
                clone.querySelectorAll(BLOCKS).forEach((block, index) => {
                    const original = originalBlocks[index];
                    const kind = Object.keys(LABELS).find(key => original.classList.contains(key + '-box')) || 'definition';
                    measure.pdfBlockColors.set(block, AlmanionPdfBlockFrames.accentFor(original, kind));
                });
                const originals = Array.from(item.element.querySelectorAll('img'));
                clone.querySelectorAll('img').forEach((image, index) => measure.pdfImages.set(image, imageSources(originals[index])));
                clone.querySelectorAll('.proof-content,.derivation-content,.english-translation-content').forEach(node => {
                    node.hidden = false;
                    node.removeAttribute('aria-hidden');
                });
                clone.querySelectorAll('details').forEach(node => { node.open = true; });
                clone.querySelectorAll('[hidden],[data-print-exclude],[data-note-filter-hidden],.note-filter-empty,button,script,.inline-edit-btn,.note-edit-btn').forEach(node => node.remove());
                // A diagram's own stylesheet is part of its drawing, not UI.
                clone.querySelectorAll('style').forEach(node => { if (!node.closest('svg')) node.remove(); });
                clone.querySelectorAll('[data-note-filter-shell]').forEach(node => node.replaceWith(...node.childNodes));
                // Restore before structural traversal: KaTeX fractions/arrows
                // contain SVG fragments, but are one formula, not illustrations.
                restoreMath(clone);
                const group = item.element.closest('.content-section');
                if (group && group !== previousGroup) {
                    const heading = group.querySelector('.part-title');
                    if (heading && item.element !== group) content.push(AlmanionPdfPagination.heading(heading.textContent, 0, measure.pdfHeadings, { margin: [0, 0, 0, 10], pageBreak: content.length ? 'before' : undefined }));
                    previousGroup = group;
                } else if (content.length) content.push({ text: '', pageBreak: 'before' });
                const converted = await children(clone, WIDTH, measure, document.documentElement.lang === 'en');
                let hasBody = false;
                converted.forEach(node => {
                    if (node.newSection && hasBody) node.pageBreak = 'before';
                    if (!node.newSection) hasBody = true;
                    content.push(node);
                });
                await new Promise(resolve => setTimeout(resolve, 0));
            }
            if (!content.length) throw new Error('В выбранных разделах нет материала для экспорта.');
            await fillIllustrations(measure.pictures);
            const pagination = window.AlmanionPdfPagination;
            if (!measure.pdfHeadings.length) content.unshift(pagination.heading(title, 0, measure.pdfHeadings));
            const definition = {
                info: { title, author: '@Almanion239', subject: 'Конспект' }, pageSize: 'A4',
                pageMargins: [39.69, 42.52, 39.69, 51.02], // 14 / 15 / 14 / 18 mm.
                defaultStyle: { font: 'NotoSans', fontSize: NOTE_FONT_SIZE, color: INK },
                content: [pagination.contents(measure.pdfHeadings, document.documentElement.lang === 'en'), ...content],
                footer: pagination.footer,
                pageBreakBefore: (node, following) => node.headlineLevel === 1 && node.pageBreak !== 'before' && following.length === 0
            };
            return await new Promise((resolve, reject) => {
                let stream;
                try {
                    // Every image/font is already local or embedded. Build a
                    // stream directly so layout failures reject this promise;
                    // the callback API otherwise throws in an internal promise
                    // and can leave the export button busy indefinitely.
                    stream = pdfMake.createPdf(definition).getStream({ bufferPages: true, autoPrint: options.autoPrint === true });
                    pagination.verify(stream._pdfMakePages, pagination.locate(stream._pdfMakePages, measure.pdfHeadings));
                    const chunks = [];
                    stream.on('data', chunk => chunks.push(chunk));
                    stream.on('error', reject);
                    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
                    const frames = window.AlmanionPdfBlockFrames;
                    const layout = frames.collect(stream._pdfMakePages, definition.pageMargins);
                    const rendered = new Set(stream._pdfMakePages.flatMap(page => page.items.map(({ item }) => item.pdfContentId).filter(Boolean)));
                    if (new Set(layout.map(frame => frame.id)).size !== measure.pdfBlockId || rendered.size !== measure.pdfLeafCount) {
                        throw new Error('Часть вложенного материала не поместилась в PDF. Экспорт остановлен, чтобы не потерять содержимое.');
                    }
                    frames.draw(stream, layout);
                    stream.end();
                } catch (error) { stream?.destroy(); reject(error); }
            });
        } finally { host.remove(); }
    }
    async function generateHandout(tasks, title, options = {}) {
        return generateHandouts([{ tasks, heading: options.heading || '' }], title, options);
    }

    async function generateHandouts(handouts, title, options = {}) {
        if (!Array.isArray(handouts) || !handouts.length || handouts.some(item => !Array.isArray(item.tasks) || !item.tasks.length)) throw new Error('В серии нет задач для печати.');
        await dependencies();
        await serifDependencies();
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;';
        host.inert = true;
        document.body.append(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = ':host{color:#17191d} .paragraph{font:13.333333px/1.15 AlmanionHandout,serif;white-space:pre-line;overflow-wrap:anywhere;text-indent:16px;text-align:justify} strong,b{font-weight:700} .handout-item{display:block;padding-left:16px;text-indent:0;margin:5px 0} .pdf-math{display:inline;vertical-align:baseline;text-indent:0}.pdf-math.display{display:block;text-align:center;margin:5px 0}.pdf-math svg{max-width:100%;height:auto}';
        shadow.append(style);
        const measure = document.createElement('div');
        measure.pdfFont = 'CMUSerif';
        measure.pdfExactBaseline = true;
        measure.pdfSumLimits = true;
        measure.pdfChunkLines = 8;
        shadow.append(measure);
        try {
            const halves = [];
            const svgHeight = line => Number(line.svg.match(/height="([\d.]+)"/)[1]) * .75;
            for (const handout of handouts) {
                const tasks = handout.tasks;
                let content = [];
                // Start at 10 pt; only dense handouts need a small, bounded reflow.
                // Longer future series continue on half-sheets, never tiny type.
                for (let fontSize = 10; fontSize >= 9; fontSize -= .25) {
                    style.textContent = style.textContent.replace(/font:[\d.]+px\/1\.15/, 'font:' + fontSize * 4 / 3 + 'px/1.15');
                    content = [];
                    // Only a heading supplied with the original handout (e.g. a camp
                    // add-on). Generated "Серия N" labels stay in the dialog/filename.
                    if (handout.heading) content.push({ columns: [{ text: handout.heading, width: HANDOUT.width, fontSize: 12, bold: true, alignment: 'center' }] });
                    for (const task of tasks) {
                        const number = document.createElement('strong');
                        number.textContent = String(task.numberText ?? task.number) + '.';
                        const description = String(task.description ?? '');
                        const nodes = [number];
                        const reference = description.match(/^\(ЛЗ[^)]*\)\)?/u);
                        let body = description;
                        if (reference) {
                            nodes.push(document.createTextNode(' '));
                            const label = document.createElement('strong'); label.textContent = reference[0]; nodes.push(label);
                            body = description.slice(reference[0].length);
                        } else nodes.push(document.createTextNode(' '));
                        // Preserve the printed theorem's numbered statements as a list,
                        // not as new task numbers or independently rewritten conditions.
                        const statements = body.match(/^[\s\S]*?(?=1\. )|[1-9]\. [\s\S]*?(?= [1-9]\. |$)/g);
                        if (statements?.length >= 3 && statements.slice(1).every((item, i) => item.startsWith((i + 1) + '. '))) {
                            nodes.push(document.createTextNode(statements[0]));
                            for (const statement of statements.slice(1)) {
                                const line = document.createElement('span'); line.className = 'handout-item'; line.textContent = statement; nodes.push(line);
                            }
                        } else nodes.push(document.createTextNode(body));
                        const lines = await paragraph(nodes, HANDOUT.width, measure);
                        if (!lines.length) throw new Error('Не удалось оформить условие задачи ' + task.number + '.');
                        lines[lines.length - 1].margin = [0, 0, 0, 0];
                        // Ordinary problems stay whole; exceptionally long conditions
                        // may continue in line groups instead of being clipped.
                        const height = lines.reduce((sum, line) => sum + svgHeight(line), 0);
                        content.push({ stack: lines, height });
                        await new Promise(resolve => setTimeout(resolve, 0));
                    }
                    const totalHeight = content.reduce((sum, block) => sum + (block.stack
                        ? block.height
                        : 21), 0);
                    if (totalHeight <= HANDOUT.height || totalHeight > HANDOUT.height * 1.25) break;
                }
                let half = [], used = 0;
                const nextHalf = () => { if (half.length) halves.push(half); half = []; used = 0; };
                for (const block of content) {
                    if (block.stack) {
                        if (block.height <= HANDOUT.height && used + block.height > HANDOUT.height) nextHalf();
                        for (const line of block.stack) {
                            const height = svgHeight(line);
                            if (height > HANDOUT.height) throw new Error('Формула слишком высокая для половины A4.');
                            if (used + height > HANDOUT.height) nextHalf();
                            half.push({ node: { ...line, margin: 0 }, y: used }); used += height;
                        }
                    } else { half.push({ node: block, y: used }); used += 21; }
                }
                nextHalf();
            }
            // Each original series starts a fresh half-sheet. Pack two halves
            // per A4; an odd final half leaves the bottom blank. All vectors,
            // original numbers and headings survive without rasterization.
            const pages = [];
            for (let i = 0; i < halves.length; i += 2) {
                const stack = halves.slice(i, i + 2).flatMap((half, slot) => half.map(item => ({ ...item.node,
                    absolutePosition: { x: HANDOUT.inset, y: slot * HANDOUT.half + HANDOUT.inset + item.y } })));
                pages.push({ stack, ...(i ? { pageBreak: 'before' } : {}) });
            }
            const definition = { info: { title, subject: 'Серия задач' }, pageSize: 'A4',
                pageMargins: [0, 0, 0, 0],
                defaultStyle: { font: 'CMUSerif', fontSize: 10, color: INK }, content: pages };
            // Exactly the same PDF is used by preview, download and printing.
            // No site header/footer, invented title, statuses or hints.
            return await new Promise((resolve, reject) => {
                let stream;
                try {
                    stream = pdfMake.createPdf(definition).getStream({ bufferPages: true, autoPrint: options.autoPrint === true });
                    const chunks = [];
                    stream.on('data', chunk => chunks.push(chunk));
                    stream.on('error', reject);
                    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
                    stream.end();
                } catch (error) { stream?.destroy(); reject(error); }
            });
        } finally { host.remove(); }
    }
    window.AlmanionPdfDownload = Object.freeze({ generate, generateHandout, generateHandouts });
})();
