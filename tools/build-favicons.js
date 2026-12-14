'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

// File names are public URLs. Sections with a homepage tile share its sprite artwork.
const sections = [
    ['ph', 'physics', 'Физика'], ['ch', 'chemistry', 'Химия'],
    ['al', 'algebra', 'Математика'], ['geo', 'geometry', 'Геометрия'],
    ['ru', 'russian', 'Русский язык ЕГЭ'], ['lit', 'literature', 'Литература'],
    ['en', 'english', 'English'], ['ph-exam', 'physics-exam', 'Билеты по физике'],
    ['mc', 'matcenter', 'МатЦентр'], ['lik', 'likbez', 'Ликбезы'],
    ['geography', 'geography', 'География'], ['duty', 'duty', 'Дежурство'],
    ['tour', 'tour', 'Турслёт'], ['games', 'games', 'Игры'], ['contests', 'contests', 'Олимпиады'],
    ['forecast', 'forecast', 'Прогнозы',
        '<path d="M3 19l5.5-5.5 4.3 3.3L19 7" stroke-width="2.4"/>\n' +
        '<use href="#subject-star" transform="translate(19 7) scale(.93)"/>']
];

const tiles = [
    { suffix: '', night: false, background: '#f8f8fc' },
    { suffix: '-dark', night: true, background: '#191922' },
    { suffix: '-graphite', night: false, background: '#fafafa', ink: '#505050' },
    { suffix: '-graphite-dark', night: true, background: '#181818', ink: '#d4d4d4' }
];

// A tab icon has its own document. Inline the referenced ornaments and resolve
// the homepage palette at build time so the SVG needs no scripts or stylesheet.
function subjectArtwork(home, css) {
    const parts = new Map();
    for (const [markup, , id] of home.matchAll(/<(path|g) id="(subject-[\w-]+)"(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1>)/g)) {
        parts.set(id, markup.replace(' id="' + id + '"', ''));
    }
    const palettes = new Map();
    for (const [, selector, block] of css.matchAll(/([^{}]*\.subject-icon)\s*\{([^}]*--subject-gold:[^}]*)\}/g)) {
        const colors = new Map();
        for (const [, name, value] of block.matchAll(/(--subject-[\w-]+):\s*(#[\da-f]{6});/gi)) colors.set(name, value);
        palettes.set(selector.includes('.exp-dark'), colors);
    }
    if (palettes.size !== 2) throw new Error('Expected day and night subject accents');

    return (paths, tile) => {
        const colors = palettes.get(tile.night);
        const svg = paths.replace(/<use href="#(subject-[\w-]+)"([^>]*)\/>/g, (_, id, attrs) => {
            if (!parts.has(id)) throw new Error('Missing ornament ' + id);
            return '<g' + attrs + '>' + parts.get(id) + '</g>';
        }).replace(/var\((--subject-[\w-]+)\)/g, (_, key) => {
            if (!colors.has(key)) throw new Error('Missing subject color ' + key);
            return colors.get(key);
        });
        if (!tile.ink) return svg;
        // Graphite follows the same grayscale conversion as the subject cards.
        return svg.replace(/#([\da-f]{2})([\da-f]{2})([\da-f]{2})\b/gi, (_, r, g, b) => {
            const gray = Math.round(.2126 * parseInt(r, 16) + .7152 * parseInt(g, 16) + .0722 * parseInt(b, 16));
            return '#' + gray.toString(16).padStart(2, '0').repeat(3);
        });
    };
}

function buildFavicons() {
    const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
    const home = read('index.html');
    const css = read('styles/home-dashboard.css');
    const artwork = subjectArtwork(home, css);
    const bookPath = read('images/almanion-wordmark.svg').match(/<path id="book-a"[^>]*\sd="([^"]+)"/)[1];
    const icons = {};
    for (const [key, symbol, title, glyph] of sections) {
        const mark = glyph ? null : home.match(new RegExp('<symbol id="academic-' + symbol + '"([^>]*)>([\\s\\S]*?)</symbol>'));
        if (!glyph && !mark) throw new Error('Missing homepage symbol academic-' + symbol);
        const paths = glyph || mark[2].trim();
        const size = glyph ? 24 : Number(mark[1].match(/viewBox="0 0 (\d+) \1"/)[1]);
        const stroke = mark?.[1].match(/stroke-width="([\d.]+)"/)?.[1] || '1.8';
        const extent = size + 2;
        const subject = symbol === 'algebra' ? 'math' : symbol;
        const palette = css.match(new RegExp('data-subject="' + subject + '"[^{}]*\\{\\s*--subject-light: (#[a-f0-9]+); --subject-dark: (#[a-f0-9]+)', 'i'));
        // Games and contests use the site's default indigo accent on the home page.
        const [, light, dark] = palette || [null, '#5147a5', '#a6aaff'];
        for (const tile of tiles) {
            const { suffix, night, background, ink } = tile;
            const color = ink || (night ? dark : light);
            icons['favicon-' + key + suffix + '.svg'] = [
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ' + extent + ' ' + extent + '">',
                '  <title>' + title + '</title>',
                '  <rect x="-1" y="-1" width="' + extent + '" height="' + extent + '" rx="' + Math.round(extent / 5) + '" fill="' + background + '"/>',
                '  <g color="' + color + '" fill="none" stroke="currentColor" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round">',
                '    ' + artwork(paths, tile).replace(/\s*\n\s*/g, '\n    '),
                '  </g>', '</svg>', ''
            ].join('\n');
        }
    }
    for (const tile of [...tiles, { ...tiles[0], app: true }]) {
        const { app, background, night, suffix } = tile;
        const file = app ? 'app-icon.svg' : 'favicon' + suffix + '.svg';
        const [x, y, size, radius] = app ? [-5, -5, 34, 0] : [-2, -2, 28, 5];
        const ink = tile.ink || (night ? '#818CF8' : '#626bd4');
        const dimensions = app ? ' width="512" height="512"' : '';
        const initial = '<path id="book-a" fill="' + ink + '" fill-rule="evenodd" d="' + bookPath + '"/>';
        const star = '<use href="#subject-star" transform="translate(12 3.3) scale(.73)"/>';
        icons[file] = [
            '<svg xmlns="http://www.w3.org/2000/svg"' + dimensions + ' viewBox="' + [x, y, size, size].join(' ') + '">',
            '  <title>Almanion</title>',
            '  <rect x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '" rx="' + radius + '" fill="' + background + '"/>',
            '  ' + initial,
            ...(app ? [] : ['  ' + artwork(star, tile)]),
            '</svg>', ''
        ].join('\n');
    }
    return icons;
}

if (require.main === module) {
    for (const [file, svg] of Object.entries(buildFavicons())) {
        fs.writeFileSync(path.join(root, 'favicons', file), svg);
    }
}

module.exports = { buildFavicons };
