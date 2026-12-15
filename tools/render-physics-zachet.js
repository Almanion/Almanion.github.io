#!/usr/bin/env node
'use strict';

// Run from the checkout with node tools/render-physics-zachet.js after editing physics-zachet.html.
const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { MIME_TYPES, resolveRequest } = require('./serve-static');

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
        await page.emulateMedia({ media: 'print' });
        await page.goto(site + 'physics-zachet.html');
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
