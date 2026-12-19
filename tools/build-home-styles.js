'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const dashboardPath = 'styles/home-dashboard.css';
const compactStylesheets = new Set([dashboardPath, 'styles/site/00-components.css', 'styles/site/20-layout-content.css']);
function compileStylesheet(css) {
    return esbuild.transformSync(css, { loader: 'css', minifyWhitespace: true }).code;
}

// The page and all its imported styles must identify their exact contents.
// Unique filenames survive even an old worker's ignoreSearch cache lookup.
function build(site) {
    const paths = new Map();
    const visiting = new Set();
    const local = (from, value) => {
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value)) return null;
        const resolved = new URL(value, 'https://build.invalid/' + from);
        return decodeURIComponent(resolved.pathname).replace(/^\//, '');
    };
    function stylesheet(file) {
        if (paths.has('/' + file)) return paths.get('/' + file);
        if (visiting.has(file)) throw new Error('Circular stylesheet import: ' + file);
        visiting.add(file);
        let css = fs.readFileSync(path.join(site, file), 'utf8');
        if (compactStylesheets.has(file)) {
            css = compileStylesheet(css);
            fs.writeFileSync(path.join(site, file), css);
        }
        css = css.replace(/(@import\s+(?:url\(\s*)?)(?:"([^"]+)"|'([^']+)'|([^\s;)'"(]+))(\s*\)?)/gi,
            (all, before, double, single, bare, after) => {
                const child = local(file, double || single || bare);
                return child ? before + '"' + stylesheet(child) + '"' + after : all;
            });
        // Root-level style-new.css moves under styles/releases; preserve all
        // font/image references independently of the copied file's directory.
        css = css.replace(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)/gi,
            (all, double, single, bare) => {
                const value = double || single || bare;
                const target = local(file, value);
                if (!target || value.startsWith('/')) return all;
                const resolved = new URL(value, 'https://build.invalid/' + file);
                return 'url("/' + target + resolved.search + resolved.hash + '")';
            });
        const version = crypto.createHash('sha256').update(css).digest('hex').slice(0, 16);
        const folder = file.includes('/') ? path.posix.dirname(file) : 'styles/releases';
        const name = path.posix.basename(file, '.css') + '.' + version + '.css';
        const output = folder + '/' + name;
        fs.mkdirSync(path.join(site, folder), { recursive: true });
        fs.writeFileSync(path.join(site, output), css);
        paths.set('/' + file, '/' + output);
        visiting.delete(file);
        return '/' + output;
    }
    function rewritePage(page) {
        const target = path.join(site, page);
        const original = fs.readFileSync(target, 'utf8');
        const html = original.replace(/<link\b[^>]*>/gi, tag => {
            if (!/\brel=["']stylesheet["']/i.test(tag)) return tag;
            return tag.replace(/\bhref=(["'])([^"']+)\1/i, (all, quote, value) => {
                const file = local(page, value);
                if (!file) return all;
                const shared = paths.get('/' + file);
                if (!shared && page !== 'index.html' && file !== 'styles/site/reader.css') return all;
                return 'href=' + quote + (shared || stylesheet(file)) + quote;
            });
        });
        if (html !== original) fs.writeFileSync(target, html);
    }
    rewritePage('index.html');
    for (const page of fs.readdirSync(site)) {
        if (page.endsWith('.html') && page !== 'index.html') rewritePage(page);
    }
    return paths;
}

module.exports = { build, compactStylesheets, compileStylesheet, dashboardPath, compileDashboard: compileStylesheet };
