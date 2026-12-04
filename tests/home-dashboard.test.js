'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('index.html');
const css = read(path.join('styles', 'home-dashboard.css'));
const client = read('home-dashboard.js');
const editor = read('home-quick-editor.js');
const shell = JSON.parse(read(path.join('performance', 'sw-shell.json'))).assets;

const dashboardStyle = page.match(/href="styles\/home-dashboard\.css\?v=(\d{8})-\d+"/);
assert.ok(dashboardStyle && dashboardStyle[1] >= '20261122',
    'the source homepage must request the subject palette stylesheet or a newer version');
assert.match(page, /home-dashboard\.js\?v=[\w-]+/, 'personal dashboard controller must be versioned');
assert.doesNotMatch(page, /<script[^>]+src="home-dashboard\.js/, 'personalization must load during idle time, not block first paint');
assert.match(page, /class="extra-section home-quick-section"[^>]*aria-labelledby="homeQuickTitle"/);
assert.match(page, /id="homeQuickTitle">Быстрый доступ</);
assert.match(page, /id="homeQuickCustomize"[^>]*hidden/, 'personalization starts hidden until authentication is known');
assert.match(page, /id="homeQuickDialog"[^>]*aria-modal="true"/);
assert.match(page, /id="homeQuickGrid"[^>]*data-count="3"/);
assert.match(page, /class="subjects-toolbar"/);
assert.match(page, /id="homeSubjectsTitle">Предметы</);
const quickPosition = page.indexOf('<section class="extra-section home-quick-section"');
const dailyPosition = page.indexOf('id="homeDailyDuty"');
const directoryPosition = page.indexOf('<div class="home-content-grid"');
assert.ok(quickPosition >= 0 && quickPosition < dailyPosition && dailyPosition < directoryPosition,
    'first-paint markup must place Quick Access, daily duty and the directory in that order');
assert.equal((page.match(/href="matcenter\.html"/g) || []).length, 1);
assert.equal((page.match(/href="likbez\.html"/g) || []).length, 1);
assert.equal((page.match(/href="physics-10\.html"/g) || []).length, 2,
    'physics appears once in quick access and once in the 10th-grade grid');
assert.match(page, /id="homeAdditionalTitle">Дополнительно</, 'services must remain available independently of personal shortcuts');
assert.match(page, /id="homeAdditionalEnglish" hidden/, 'the private service starts hidden');
assert.match(page, /2026—2027/, 'the footer follows the current school year');
assert.doesNotMatch(page, /Короткие курсы/, 'the Likbez card must not include a redundant subtitle');
assert.doesNotMatch(client, /Короткие курсы/, 'the dynamic Likbez card must not restore a redundant subtitle');

assert.match(css, /\.home-quick-grid[\s\S]*?grid-template-columns:\s*repeat\(auto-fit/);
assert.match(css, /\.home-quick-grid > \.home-quick-card[\s\S]*?min-height:\s*80px/);
assert.match(css, /\.grade-panel > \.subjects-grid[\s\S]*?grid-template-columns:\s*repeat\(2/);
assert.match(css, /\.grade-panel > \.subjects-grid > \.subject-card[\s\S]*?min-height:\s*150px/);
assert.match(page, /<aside class="home-secondary">[\s\S]*<section class="class-section"/,
    'class pages must remain independent of the selected grade');
assert.match(page, /<main class="home-container"/);
assert.match(page, /id="homeControls"/, 'account and settings must belong to the header');
assert.doesNotMatch(page, /<style>/, 'the homepage must have a single maintained layout stylesheet');
assert.match(page, /id="gradeTabArchive"[^>]*aria-controls="gradePanelArchive"/);
assert.match(page, /id="gradePanelArchive"[^>]*aria-labelledby="gradeTabArchive"/);
assert.match(page, /id="homeControls"[\s\S]*?<details[^>]*id="homeAdminTools"[\s\S]*?id="homePrivilegedActions"[\s\S]*?<\/header>/,
    'the tools disclosure must belong to the header');
assert.match(css, /@media \(max-width: 768px\)[\s\S]*?\.home-quick-grid\[data-count="3"\]\s*\{\s*grid-template-columns:\s*repeat\(3/,
    'the default three shortcuts must retain one mobile row without imposing three columns on larger selections');
assert.match(css, /#homeControls > button, #homeAdminTools > summary\s*\{[^}]*height:\s*var\(--header-control-height\);/s,
    'header tools must keep a full-height touch target inside the compact strip');
assert.match(client, /const MAX_ITEMS = 5/);
assert.match(client, /homeQuickAccessByUser/);
assert.match(client, /api\.update\(\{ \[SETTINGS_KEY\]: map \}, \{ apply: false \}\)/,
    'personal quick access must use the account-synced settings channel');
assert.match(client, /home-quick-editor\.js\?v=20261204-1/,
    'the larger editor must stay out of the initial JavaScript path');
assert.match(editor, /const MAX_ITEMS = 5/);
assert.match(editor, /dashboard\(\)[\s\S]*?api\.saveSelection\(draft\)/,
    'the lazy editor must save through the account-aware dashboard controller');
assert.ok(shell.includes('/' + dashboardStyle[0].slice(6, -1)), 'precache the stylesheet actually requested by the homepage');
assert.ok(shell.includes('/home-dashboard.js?v=20261204-3'));
assert.ok(shell.includes('/home-quick-editor.js?v=20261204-1'));

console.log('home dashboard layout: all tests passed');
