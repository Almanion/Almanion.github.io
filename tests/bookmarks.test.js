'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'bookmarks.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles', 'bookmarks.css'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'note-runtime.js'), 'utf8');

assert.match(script, /dataset\.noteBlock \|\| box\.dataset\.kcId/,
    'bookmark identity must prefer the stable constructor block id');
assert.match(script, /'__b__' \+ encodeURIComponent\(key\)/,
    'new bookmark ids must encode the stable block id');
assert.match(script, /function migrateLegacyBookmark/,
    'old positional bookmarks must be migrated');
assert.match(script, /almanion-account-ready/,
    'bookmarks loaded before Firebase must reconnect when the account becomes ready');
assert.match(script, /target\.origin !== location\.origin/,
    'bookmark navigation must stay on the same site');
assert.match(script, /RESTORE_TARGET_KEY[\s\S]*sessionStorage\.removeItem/,
    'a pending cross-page target must be cleared after restoration');
assert.match(script, /function undoLastRemoval/,
    'deleting a bookmark from the list must be reversible');
assert.match(script, /event\.key === 'Escape'/,
    'the bookmarks dialog must close from the keyboard');
assert.match(script, /event\.key !== 'ArrowUp' && event\.key !== 'ArrowDown'/,
    'manual order must also be available from the keyboard');
assert.match(script, /function deduplicateEntries/,
    'legacy and stable bookmark records must be collapsed before rendering');
assert.match(script, /if \(activeDrag \|\| orderPersisting\)/,
    'cloud updates must not rebuild the list while a bookmark is moving');
assert.match(script, /className = 'bm-drop-placeholder'/,
    'pointer sorting must move one floating card around a stable placeholder');
assert.match(script, /Array\.from\(new Set\(\(orderedIds \|\| \[\]\)/,
    'persisted bookmark order must never contain duplicate ids');

assert.match(css, /\.bookmarks-view > \.bookmarks-overlay[\s\S]*?position:\s*static/,
    'desktop bookmarks must be inside the contents sidebar');
assert.match(css, /@media \(max-width: 768px\)[\s\S]*?height:\s*67dvh/,
    'mobile bookmarks must open as a partial-height sheet');
assert.match(css, /\.bookmark-btn:not\(\.bookmarked\):hover \.bookmark-icon[\s\S]*fill:\s*none !important/,
    'hover must not make an unsaved bookmark look filled');
assert.match(css, /\.copyable-block > \.bookmark-btn[\s\S]*position:\s*absolute/,
    'copy and bookmark actions must share one anchored block control row');
assert.match(css, /\.bm-drop-placeholder/,
    'bookmark sorting must expose a stable visual drop target');
assert.match(runtime, /ensure\('bookmarks'\)/,
    'bookmarks must load without waiting for account initialization');

['geometry-formulas.html', 'physics-exam.html'].forEach(function (page) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /styles\/bookmarks\.css\?v=20261129-2/,
        page + ' must load the redesigned bookmarks layer');
    assert.match(html, /bookmarks\.js\?v=20261130-1/,
        page + ' must load the current bookmarks runtime');
});

console.log('bookmarks: interface and lifecycle checks passed');
