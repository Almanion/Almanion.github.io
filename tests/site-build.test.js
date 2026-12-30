'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BuildSite = require('../tools/build-site.js');
const ValidateSite = require('../tools/validate-site.js');
const ServiceWorker = require('../performance/build-service-worker.js');

const config = BuildSite.readConfig();
const windowsText = Buffer.from('Текст\r\nnext\r\n', 'utf8');
assert.deepStrictEqual(BuildSite.normalizePublicText('matcenter/00-core.js', windowsText), Buffer.from('Текст\nnext\n'));
assert.strictEqual(BuildSite.normalizePublicText('images/example.png', windowsText), windowsText, 'binary artifacts stay byte-exact');
assert.strictEqual(BuildSite.normalizePublicText('games/orbital-courier/index.html', windowsText), windowsText, 'the supplied game stays byte-exact');
assert.deepStrictEqual(BuildSite.normalizePublicText('legacy.txt', Buffer.from([0xff, 13, 10, 0xfe])), Buffer.from([0xff, 10, 0xfe]), 'non-UTF8 bytes survive normalization');
if (process.env.ALMANION_TEST_SITE) {
    // Reader and search cache revisions must leave the standalone games
    // byte-for-byte identical to the tracked builds, including all assets.
    const root = path.resolve(__dirname, '..');
    const gameFiles = new Set(BuildSite.trackedFiles(root).filter(file =>
        /^games\/[^/]+\//.test(file) && BuildSite.isPublishable(file, config)));
    for (const file of BuildSite.walkFiles(process.env.ALMANION_TEST_SITE)) {
        const content = fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, file));
        assert.deepStrictEqual(BuildSite.normalizePublicText(file, content), content, `${file}: generated output must also use canonical line endings`);
        if (/^games\/[^/]+\//.test(file)) {
            assert.ok(gameFiles.delete(file), 'Unexpected game asset in site build: ' + file);
            assert.ok(content.equals(fs.readFileSync(path.join(root, file))), 'Site build changed game asset: ' + file);
        }
    }
    assert.deepStrictEqual([...gameFiles], [], 'Missing game assets in site build');
    const presentation = 'presentation/index.html';
    const defense = fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, presentation));
    assert.ok(defense.equals(BuildSite.normalizePublicText(presentation, fs.readFileSync(path.join(root, presentation)))),
        'The published presentation must match the verified standalone demo');
    assert.ok(!defense.includes('/single-visit.js'), 'The demo must never open the site-wide visit overlay');
    for (const [page, script] of [
        ['forecast.html', 'account.js?v=20261220-1'],
        ['index.html', 'note-runtime.js?v=20261226-1'],
        ['index.html', 'script.js?v=20261226-1'],
        ['index.html', 'settings.js?v=20261217-1'],
        ['matcenter.html', 'matcenter/runtime.js?v=20261226-1'],
        ['physics-10.html', 'script.js?v=20261226-1'],
        ['physics-10.html', 'experimental-reader.js?v=20261224-1'],
        ['physics-zachet.html', 'note-runtime.js?v=20261226-1'],
        ['profile.html', 'account.js?v=20261220-1']
    ]) {
        const html = fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, page), 'utf8');
        assert.ok(html.includes(`src="${script}"`), `${page} must fetch the current shared interface scripts`);
    }
    const home = fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, 'index.html'), 'utf8');
    const manifest = fs.readFileSync(path.join(process.env.ALMANION_TEST_SITE, 'sw-manifest.js'), 'utf8');
    const shell = new Set(ValidateSite.serviceWorkerManifestReferences('sw-manifest.js', manifest).map(ref => ref.value));
    for (const { value } of ValidateSite.htmlReferences('index.html', home)) {
        if (/(?:^|\/)home-(?:motion|dashboard)\./.test(value)) {
            assert.ok(shell.has('/' + value.replace(/^\//, '')), `The offline homepage must cache its exact asset URL: ${value}`);
        }
    }
}

assert.deepStrictEqual(['b', 'A', 'a'].sort(BuildSite.compareNames), ['A', 'a', 'b']);
const activeCard = '<a href="physics-10.html" class="subject-card"><span class="status-badge status-active"><span class="badge-icon">+</span>Активно</span><h3>Физика</h3></a>';
assert.strictEqual(BuildSite.updateSubjectStatus(activeCard, { page: 'physics-10.html' }, false), '<a href="physics-10.html" class="subject-card"><span class="status-badge">Готовится</span><h3>Физика</h3></a>');
assert.strictEqual(BuildSite.updateSubjectStatus(activeCard, { page: 'physics.html' }, false), activeCard);
const archivedCard = '<a href="physics-8.html" class="subject-card"><span class="archive-grade">8 класс</span></a>';
assert.strictEqual(BuildSite.updateSubjectStatus(archivedCard + activeCard, { page: 'physics-8.html' }, false), archivedCard + activeCard,
    'an archived subject without a status must not overwrite the next card badge');
assert.strictEqual(BuildSite.updateSubjectStatus(BuildSite.updateSubjectStatus(activeCard, { page: 'physics-10.html' }, false), { page: 'physics-10.html' }, true), '<a href="physics-10.html" class="subject-card"><span class="status-badge status-active">Активно</span><h3>Физика</h3></a>');

assert.strictEqual(BuildSite.isPublishable('index.html', config), true);
assert.strictEqual(BuildSite.isPublishable('style-new.css', config), true);
assert.strictEqual(BuildSite.isPublishable('chemistry-interactive.js', config), true);
assert.strictEqual(BuildSite.isPublishable('search-index.json', config), true);
assert.strictEqual(BuildSite.isPublishable('unexpected-debug.html', config), false);
assert.strictEqual(BuildSite.isPublishable('private-helper.js', config), false);
assert.strictEqual(BuildSite.isPublishable('styles/site/index.css', config), true);
assert.strictEqual(BuildSite.isPublishable('russian-ege.html', config), true);
assert.strictEqual(BuildSite.isPublishable('content/physics/manifest.json', config), true);
for (const asset of ['forecast.html', 'physics-forecast.html', 'physics-forecast-core.js', 'physics-forecast-composer.js', 'physics-forecast-drafts.js', 'physics-forecast-admin.js', 'admin-forecasts.js', 'physics-forecast-ledger.js', 'physics-forecast-chart.js', 'physics-forecast-guide.js', 'physics-forecast-notifications.js', 'physics-forecast.js', 'styles/physics-forecast.css']) {
    assert.equal(BuildSite.isPublishable(asset, config), true, asset);
}
assert.strictEqual(BuildSite.isPublishable('dead souls/text/chapter-1.txt', config), true);
assert.strictEqual(BuildSite.isPublishable('games/orbital-courier/index.html', config), true);
assert.strictEqual(BuildSite.isPublishable('games/orbital-courier/LICENSE.txt', config), true);
assert.strictEqual(BuildSite.isPublishable('presentation/index.html', config), true);
assert.strictEqual(BuildSite.isPublishable('project-docs/almanion-defense/source/animation/director.js', config), false);
assert.strictEqual(BuildSite.isPublishable('tests/home-motion.test.js', config), false);
assert.strictEqual(BuildSite.isPublishable('tools/build-notes.js', config), false);
assert.strictEqual(BuildSite.isPublishable('firebase/database.rules.json', config), false);
assert.strictEqual(BuildSite.isPublishable('apps-script.gs', config), false);
assert.strictEqual(BuildSite.isPublishable('package.json', config), false);
assert.strictEqual(BuildSite.isPublishable('constructor/README.md', config), false);

assert.deepStrictEqual(
    ValidateSite.resolveLocalReference('styles/site/index.css', '../tokens.css?v=2#theme'),
    { pathname: 'styles/tokens.css' }
);
assert.deepStrictEqual(
    ValidateSite.resolveLocalReference('index.html', '/physics.html#mechanics'),
    { pathname: 'physics.html' }
);
assert.deepStrictEqual(
    ValidateSite.resolveLocalReference('index.html', '/?source=pwa'),
    { pathname: 'index.html' }
);
assert.strictEqual(ValidateSite.resolveLocalReference('index.html', 'https://cdn.example.test/file.js'), null);
assert.strictEqual(ValidateSite.resolveLocalReference('index.html', '#section'), null);
assert.strictEqual(ServiceWorker.normalizedPath('/?source=pwa'), 'index.html');
assert.strictEqual(ServiceWorker.normalizedPath('/styles/site/index.css?v=2'), 'styles/site/index.css');

const references = ValidateSite.htmlReferences('index.html', `
    <a href="physics.html#intro">Physics</a>
    <img src="images/example.png" srcset="images/example.png 1x, images/example@2x.png 2x">
    <button data-action="launch">Launch</button>
    <script src=script.js></script>
`);
assert.deepStrictEqual(references.map(item => item.value), [
    'physics.html#intro',
    'images/example.png',
    'script.js',
    'images/example.png',
    'images/example@2x.png'
]);

const embeddedReferences = ValidateSite.htmlReferences('geography/index.html', `
    <iframe title="Map > preview" data-srcdoc="&lt;a href=&quot;https://example.test/&quot;&gt;Map&lt;/a&gt; action=document.createElement(&quot;div&quot;)" src="frame.html"></iframe>
    <a href="../">Home</a><img alt="text src='fake.png'" src="real.png">
`);
assert.deepStrictEqual(embeddedReferences.map(item => item.value), ['frame.html', '../', 'real.png'],
    'embedded documents and quoted text must not create fake references or hide real outer links');

function writeFixtureMetadata(site) {
    const metadata = {
        schemaVersion: 1,
        artifact: BuildSite.hashArtifact(site),
        source: { revision: 'fixture-revision', timestamp: '2026-09-07T00:00:00.000Z' },
        generator: { subjects: 0, sections: 0, search: { entries: 0, bytes: 32, version: 'fixture' } }
    };
    fs.writeFileSync(path.join(site, '_build.json'), `${JSON.stringify(metadata, null, 2)}\n`);
}

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'almanion-site-validation-'));
try {
    fs.mkdirSync(path.join(fixture, 'styles', 'site'), { recursive: true });
    fs.writeFileSync(path.join(fixture, '.nojekyll'), '');
    fs.writeFileSync(path.join(fixture, 'index.html'), '<link rel="stylesheet" href="styles/site/index.css"><a href="offline.html">Offline</a>');
    fs.writeFileSync(path.join(fixture, 'offline.html'), '<a href="/">Home</a>');
    fs.writeFileSync(path.join(fixture, 'manifest.json'), '{"start_url":"/"}');
    fs.writeFileSync(path.join(fixture, 'search-index.json'), '{"schemaVersion":1,"entries":[]}');
    fs.writeFileSync(path.join(fixture, 'sw.js'), "const APP_SHELL = ['/index.html', '/offline.html'];");
    fs.writeFileSync(path.join(fixture, 'sw-manifest.js'), 'self.__ALMANION_SW_MANIFEST = Object.freeze({"version":"fixture","shell":["/index.html","/offline.html"]});\n');
    fs.writeFileSync(path.join(fixture, 'styles', 'site', 'index.css'), 'body { background: none; }');
    writeFixtureMetadata(fixture);

    const valid = ValidateSite.validate({ site: fixture });
    assert.strictEqual(valid.metadata.source.revision, 'fixture-revision');

    fs.mkdirSync(path.join(fixture, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(fixture, 'tests', 'leak.test.js'), '');
    writeFixtureMetadata(fixture);
    assert.throws(
        () => ValidateSite.validate({ site: fixture }),
        /non-public file in artifact: tests\/leak\.test\.js/
    );
} finally {
    fs.rmSync(fixture, { recursive: true, force: true });
}

console.log('site build: all tests passed');
