'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('index.html');
const css = read(path.join('styles', 'home-dashboard.css'));
const client = read('home-dashboard.js');
const shell = JSON.parse(read(path.join('performance', 'sw-shell.json'))).assets;

const dashboardStyle = page.match(/href="styles\/home-dashboard\.css\?v=(\d{8})-\d+"/);
assert.ok(dashboardStyle && dashboardStyle[1] >= '20261122',
    'the source homepage must request the subject palette stylesheet or a newer version');
assert.match(page, /home-dashboard\.js\?v=[\w-]+/, 'personal dashboard controller must be versioned');
assert.doesNotMatch(page, /<script[^>]+src="home-dashboard\.js/, 'personalization must load during idle time, not block first paint');
assert.match(page, /class="extra-section home-quick-section"[^>]*aria-labelledby="homeQuickTitle"/);
assert.match(page, /id="homeQuickTitle">Быстрый доступ</);
assert.doesNotMatch(page, /id="homeQuick(?:Customize|Dialog)"/);
assert.match(page, /id="homeAdditionalToggle"[^>]+aria-controls="homeAdditionalGrid"[^>]+aria-expanded="false"[^>]+hidden/);
assert.match(page, /id="homeQuickGrid"[^>]*data-count="3"/);
assert.match(page, /class="subjects-toolbar"/);
assert.match(page, /id="homeSubjectsTitle">Предметы</);
const quickPosition = page.indexOf('<section class="extra-section home-quick-section"');
const dailyPosition = page.indexOf('id="homeDailyDuty"');
const directoryPosition = page.indexOf('<div class="home-content-grid"');
assert.ok(quickPosition >= 0 && quickPosition < dailyPosition && dailyPosition < directoryPosition,
    'first-paint markup must place Quick Access, daily duty and the directory in that order');
assert.equal((page.match(/href="matcenter\.html"/g) || []).length, 2);
assert.equal((page.match(/href="likbez\.html"/g) || []).length, 1);
assert.equal((page.match(/href="physics-10\.html"/g) || []).length, 2,
    'physics appears once in quick access and once in the 10th-grade grid');
assert.match(page, /id="homeAdditionalTitle">Дополнительно</, 'services must remain available independently of personal shortcuts');
assert.match(page, /id="homeAdditionalEnglish" hidden/, 'the private service starts hidden');
assert.doesNotMatch(page, /class="home-footer"|id="homeEdition"|t\.me\/Almanion239|href="watch\/"/, 'the home page omits the former footer');
assert.doesNotMatch(page, /Короткие курсы/, 'the Likbez card must not include a redundant subtitle');
assert.doesNotMatch(client, /Короткие курсы/, 'the dynamic Likbez card must not restore a redundant subtitle');

assert.match(css, /\.home-quick-grid[\s\S]*?grid-template-columns:\s*repeat\(auto-fit/);
assert.match(css, /\.home-quick-grid > \.home-quick-card[\s\S]*?min-height:\s*80px/);
assert.match(css, /\.grade-panel > \.subjects-grid[\s\S]*?grid-template-columns:\s*repeat\(2/);
assert.match(css, /\.grade-panel > \.subjects-grid > \.subject-card[\s\S]*?min-height:\s*150px/);
const additional = page.match(/<aside class="home-secondary">\s*<section class="home-additional-section"[\s\S]*?<\/section>/)[0];
const additionalSubjects = Array.from(additional.matchAll(/<a\b[^>]*\bdata-subject="([^"]+)"/g), match => match[1]);
assert.deepStrictEqual(additionalSubjects.slice(0, 4), ['duty', 'matcenter', 'likbez', 'games']);
assert.match(page, /<main class="home-container"/);
assert.match(page, /id="homeControls"/, 'account and settings must belong to the header');
assert.doesNotMatch(page, /<style>/, 'the homepage must have a single maintained layout stylesheet');
assert.match(page, /id="gradeTabArchive"[^>]*aria-controls="gradePanelArchive"/);
assert.match(page, /id="gradePanelArchive"[^>]*aria-labelledby="gradeTabArchive"/);
assert.match(page, /id="homeControls"[\s\S]*?<details[^>]*id="homeAdminTools"[\s\S]*?id="homePrivilegedActions"[\s\S]*?<\/header>/,
    'the tools disclosure must belong to the header');
assert.match(css, /@media \(max-width: 1000px\)[\s\S]*?\.home-quick-grid\s*\{\s*grid-template-columns:\s*repeat\(3/,
    'tablet shortcuts keep their published three-column default');
assert.match(css, /#homeControls > button, #homeAdminTools > summary\s*\{[^}]*height:\s*var\(--header-control-height\);/s,
    'header tools must keep a full-height touch target inside the compact strip');
assert.match(client, /const MAX_ITEMS = 5/);
assert.doesNotMatch(client, /homeQuickAccessByUser|saveSelection|home-quick-editor/);
assert.match(client, /AlmanionHomeRecents\?\.read/);
assert.ok(shell.includes('/' + dashboardStyle[0].slice(6, -1)), 'precache the stylesheet actually requested by the homepage');
const script = page.match(/script\.src = '(home-dashboard\.js\?v=[\w-]+)'/)[1];
assert.ok(shell.includes('/' + script));
assert.ok(!shell.some(url => url.includes('home-quick-editor')));

console.log('home dashboard layout: all tests passed');
