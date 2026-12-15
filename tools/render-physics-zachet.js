#!/usr/bin/env node
'use strict';

// Run from the checkout with node tools/render-physics-zachet.js after editing physics-zachet.html.
const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { MIME_TYPES, resolveRequest } = require('./serve-static');

// Convert the ordinary subject reader into print sheets in memory. All answers,
// images and links come from the page. Only the contents and folios are added.
function prepareSheets() {
    const topics = Array.from(document.querySelectorAll('article.topic'));
    const layout = document.createElement('main');
    const contents = document.createElement('section');
    contents.id = 'p1';
    contents.innerHTML = String.raw`<h1>Физика зачёт 16.12</h1>
        <p class="subtitle">10 класс · Молекулярная физика, термодинамика и измерения<br>8 класс · Тепловые явления</p>
        <div class="toc"><div></div><div></div></div>
        <div class="key">
            <h3>Обозначения и постоянные</h3>
            <p>\(A'\) — работа газа, \(A=-A'\) — работа внешних сил. Газ получает теплоту при \(Q&gt;0\) и отдаёт при \(Q&lt;0\). В газовых законах \(T\) выражают в кельвинах.</p>
            <p>\(N_A\approx6{,}02\cdot10^{23}\,\text{моль}^{-1}\), &ensp;\(k\approx1{,}38\cdot10^{-23}\,\text{Дж/К}\), &ensp;\(R=N_Ak\approx8{,}31\,\frac{\text{Дж}}{\text{моль}\cdot\text{К}}\).</p>
        </div>`;
    const columns = contents.querySelectorAll('.toc > div');
    function footer(sheet, no, sources) {
        const bar = document.createElement('footer');
        bar.innerHTML = '<span></span><a class="folio" href="#p1" aria-label="Содержание"></a>';
        bar.firstChild.innerHTML = sources;
        bar.lastChild.textContent = no + ' / ' + (topics.length + 1);
        sheet.append(bar);
    }
    footer(contents, 1, 'Almanion · Физика');
    layout.append(contents);
    let previousPart;
    for (const [i, topic] of topics.entries()) {
        const section = topic.closest('[data-part]');
        const part = section.querySelector('.part-title').textContent.replace(/^\d+\.\s*/, '');
        const header = topic.querySelector('.topic-title');
        const no = i + 2;
        const sheet = document.createElement('section');
        sheet.id = 'p' + no;
        sheet.className = topic.dataset.pdfLayout || '';
        sheet.dataset.part = section.dataset.part;
        const title = header.textContent.match(/^\d+\.(\d+)\s+(.+)$/);
        sheet.innerHTML = '<div class="kicker"></div><h2></h2>';
        sheet.firstChild.textContent = part + ' · ' + title[1];
        sheet.lastChild.textContent = title[2];
        const column = columns[Number(i >= Math.floor(topics.length / 2))];
        if (previousPart !== part || !column.childElementCount) {
            const heading = document.createElement('h3');
            heading.textContent = part + (previousPart === part ? ' · продолжение' : '');
            column.append(heading);
        }
        previousPart = part;
        const entry = document.createElement('a');
        entry.href = '#' + sheet.id;
        entry.innerHTML = '<span></span><b>' + no + '</b>';
        entry.firstChild.textContent = document.querySelector('.nav-link[href="#' + topic.id + '"]').textContent;
        column.append(entry);

        const sources = topic.querySelector('.guide-sources small').innerHTML;
        topic.querySelectorAll('.topic-title, .guide-sources, [data-print-exclude]').forEach(el => el.remove());
        topic.querySelectorAll('.definition-box, .experiment-box, .derivation-box, .derivation-content').forEach(el => el.replaceWith(...el.children));
        topic.querySelectorAll('[data-subheading], .subsection-title').forEach(el => {
            const h = document.createElement('h3');
            h.textContent = el.textContent;
            el.replaceWith(h);
        });
        topic.querySelectorAll('.guide-math, .formula-box').forEach(el => { el.className = 'math'; });
        topic.querySelectorAll('.guide-table').forEach(el => { el.className = 'matrix'; });
        topic.querySelectorAll('.guide-images').forEach(el => {
            el.className = 'art';
            el.style.setProperty('--height', el.dataset.height);
        });
        topic.querySelectorAll('img').forEach(el => { el.loading = 'eager'; });
        sheet.append(...topic.children);
        footer(sheet, no, sources);
        layout.append(sheet);
    }
    document.body.replaceChildren(layout);
    window.renderMathInElement(layout, { throwOnError: true });
}

async function render() {
    const root = path.resolve(__dirname, '..');
    const site = 'https://almanion.github.io/';
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1100, height: 1150 } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        // Keep real destination URLs in the PDF, but load every asset from this checkout.
        await page.route('**/*', async route => {
            const url = route.request().url();
            const katex = 'https://cdn.jsdelivr.net/npm/katex@' + require('katex').version + '/dist/';
            const file = url.startsWith(site) ? resolveRequest(root, url) :
                url.startsWith(katex) ? resolveRequest(path.join(root, 'node_modules/katex/dist'), '/' + url.slice(katex.length)) : null;
            if (!file) {
                errors.push('Unexpected request ' + url);
                return route.abort();
            }
            await route.fulfill({ path: file, contentType: MIME_TYPES[path.extname(file)] });
        });
        const fileName = site + 'physics-zachet.html';
        const source = await fs.readFile(path.join(root, 'physics-zachet.html'), 'utf8');
        const prefix = 'https://cdn.jsdelivr.net/npm/katex@' + require('katex').version + '/dist/';
        const css = await fs.readFile(path.join(__dirname, 'physics-zachet-print.css'), 'utf8');
        const printHtml = '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
            '<link rel="stylesheet" href="' + prefix + 'katex.min.css"><style>' + css + '</style>' +
            '<script defer src="' + prefix + 'katex.min.js"></script>' +
            '<script defer src="' + prefix + 'contrib/auto-render.min.js"></script></head><body>' +
            source.slice(source.indexOf('<nav '), source.indexOf('</main>') + 7) + '</body></html>';
        await page.route(fileName, route => route.fulfill({ contentType: 'text/html', body: printHtml }));
        await page.emulateMedia({ media: 'print' });
        await page.goto(fileName);
        await page.evaluate(prepareSheets);
        const parts = await page.evaluate(async () => {
            await Promise.all([...document.images].map(image => image.decode()));
            await document.fonts.ready;
            return [...new Set([...document.querySelectorAll('section[data-part]')].map(s => s.dataset.part))];
        });
        const checks = await page.evaluate(() => {
            if (!document.querySelector('.katex') || document.querySelector('.katex-error')) throw Error('Check math typesetting');
            return [...document.querySelectorAll('main section')].map(s => {
                const f = s.querySelector('footer');
                const space = f.getBoundingClientRect().top - f.previousElementSibling.getBoundingClientRect().bottom;
                const end = s.getBoundingClientRect().bottom - f.getBoundingClientRect().bottom;
                const wide = [...s.querySelectorAll('p, .matrix, .math, .art, .katex-display, td, th')].filter(el => el.scrollWidth > el.clientWidth + 2);
                return { page: s.id, gap: Math.floor(space + end - parseFloat(getComputedStyle(s).paddingBottom)),
                    wide: wide.map(el => el.textContent.slice(0, 40)) };
            });
        });
        console.log('Free space (px)', checks.map(s => s.page + '=' + s.gap).join(' '));
        for (const s of checks) if (s.gap < 9 || s.wide.length) errors.push(JSON.stringify(s));
        if (errors.length) throw Error(errors.join('\n'));
        if (process.argv.includes('--check')) return;
        for (const part of ['', ...parts]) {
            await page.evaluate(part => {
                const sections = [...document.querySelectorAll('main section')];
                const visible = sections.filter(s => !part || s.dataset.part === part);
                sections.forEach(s => { s.style.display = visible.includes(s) ? '' : 'none'; });
                visible.forEach((s, i) => {
                    const folio = s.querySelector('.folio');
                    folio.textContent = (i + 1) + ' / ' + visible.length;
                    folio.href = '#' + visible[0].id;
                    folio.setAttribute('aria-label', 'К началу');
                });
                document.title = 'Физика зачёт 16.12' + (part ? ' · ' + visible[0].querySelector('.kicker').textContent.split(' · ')[0] : '');
            }, part);
            const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
            await fs.writeFile(path.join(root, 'physics-zachet' + (part ? '-' + part : '') + '.pdf'), pdf);
        }
    } finally {
        await browser.close();
    }
}

render().catch(e => { console.error(e); process.exitCode = 1; });
