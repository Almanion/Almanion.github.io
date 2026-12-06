'use strict';

const assert = require('node:assert/strict');
const dashboard = require('../home-dashboard.js');

const allIds = dashboard.catalog.map(item => item.id);
const publicIds = dashboard.catalog.filter(item => !item.requiresEnglish).map(item => item.id);

assert.equal(dashboard.maxItems, 5);
assert.deepEqual(
    dashboard.normalizeSelection(['physics-10', 'physics-10', 'matcenter', 'likbez', 'tour-10-1'], allIds),
    ['physics-10', 'matcenter', 'likbez', 'tour-10-1'],
    'selection must be unique and capped at five items'
);
assert.deepEqual(
    dashboard.normalizeSelection(['english', 'matcenter'], publicIds),
    ['matcenter'],
    'an inaccessible private destination must never be rendered'
);

assert.deepEqual(
    dashboard.normalizeSelection(allIds, allIds),
    allIds.slice(0, 5),
    'desktop shows no more than five different pages'
);

// The normal entry point of every eligible page records its canonical ID.
const fs = require('node:fs');
const path = require('node:path');
for (const item of dashboard.catalog) {
    const file = item.href.endsWith('/') ? item.href + 'index.html' : item.href;
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.ok(source.includes('data-recent-page="' + item.id + '"'), file + ' must record actual arrivals');
}

console.log('home quick access: all tests passed');
