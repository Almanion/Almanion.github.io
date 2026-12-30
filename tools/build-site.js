#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const NotesBuilder = require('./build-notes.js');
const SearchIndex = require('../performance/build-search-index.js');
const DefinitionIndex = require('../performance/build-definition-index.js');
const { readerScripts, compileReaderScript } = require('../performance/reader-scripts.js');
const ServiceWorker = require('../performance/build-service-worker.js');
const OfflineLibrary = require('./build-offline.js');
const HomeStyles = require('./build-home-styles.js');
const Watch = require('./build-watch.js');
const SignalBuild = require('./build-signal.js');

const CONFIG_PATH = path.join(__dirname, 'site-files.json');

function normalizeRelative(file) {
    return String(file || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

function compareNames(left, right) {
    return left === right ? 0 : (left < right ? -1 : 1);
}

function parseArgs(argv) {
    const options = {
        root: path.resolve(__dirname, '..'),
        output: null
    };
    for (let index = 0; index < argv.length; index += 1) {
        if (argv[index] === '--root' && argv[index + 1]) options.root = path.resolve(argv[++index]);
        else if (argv[index] === '--output' && argv[index + 1]) options.output = path.resolve(argv[++index]);
        else throw new Error(`Unknown or incomplete argument: ${argv[index]}`);
    }
    if (!options.output) options.output = path.join(options.root, '_site');
    return options;
}

function readConfig(file = CONFIG_PATH) {
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    config.rootFiles = new Set(config.rootFiles || []);
    config.rootExtensions = new Set(config.rootExtensions || []);
    config.deniedPaths = (config.deniedPaths || []).map(normalizeRelative);
    config.directories = Object.fromEntries(Object.entries(config.directories || {}).map(([directory, extensions]) => [
        normalizeRelative(directory),
        new Set(extensions)
    ]));
    return config;
}

function isDenied(relative, config) {
    const normalized = normalizeRelative(relative);
    return config.deniedPaths.some(denied => normalized === denied || normalized.startsWith(`${denied}/`));
}

function isPublishable(relative, config) {
    const normalized = normalizeRelative(relative);
    if (!normalized || normalized.includes('/../') || normalized.startsWith('../') || isDenied(normalized, config)) return false;
    const parts = normalized.split('/');
    const extension = path.posix.extname(normalized).toLowerCase();
    if (parts.length === 1) return config.rootFiles.has(normalized) || config.rootExtensions.has(extension);
    const allowedExtensions = config.directories[parts[0]];
    return Boolean(allowedExtensions && allowedExtensions.has(extension));
}

function trackedFiles(root) {
    const output = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
    return output.split('\0').filter(Boolean).map(normalizeRelative).sort(compareNames);
}

function assertSafeOutput(root, output) {
    const relative = path.relative(root, output);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`Build output must be a child directory of the repository: ${output}`);
    }
}

function resetOutput(root, output) {
    assertSafeOutput(root, output);
    fs.rmSync(output, { recursive: true, force: true });
    fs.mkdirSync(output, { recursive: true });
}

function copyPublicFiles(root, output, config) {
    const files = trackedFiles(root).filter(file => isPublishable(file, config));
    for (const relative of files) {
        const source = path.join(root, relative);
        const stat = fs.lstatSync(source);
        if (!stat.isFile()) throw new Error(`Public input must be a regular file: ${relative}`);
        const target = path.join(output, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, normalizePublicText(relative, fs.readFileSync(source)));
    }
    return files;
}

function normalizePublicText(relative, content) {
    // Canonical LF output makes Windows/GitHub artifacts identical. Keep binary
    // files and the supplied standalone game byte-for-byte; its checkout already
    // has explicit eol=lf attributes. Work bytewise so legacy text encodings survive.
    if (relative.startsWith('games/orbital-courier/') || !/\.(?:html|css|js|json|svg|txt|xml|webmanifest|md|csv|tsv)$/i.test(relative)) return content;
    if (!content.includes(Buffer.from('\r\n'))) return content;
    const normalized = Buffer.allocUnsafe(content.length);
    let offset = 0;
    for (let i = 0; i < content.length; i++) {
        if (content[i] === 13 && content[i + 1] === 10) continue;
        normalized[offset++] = content[i];
    }
    return normalized.subarray(0, offset);
}

function gitValue(root, args, fallback = 'unknown') {
    try {
        return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim() || fallback;
    } catch (_error) {
        return fallback;
    }
}

function walkFiles(directory, prefix = '') {
    const files = [];
    const entries = fs.readdirSync(directory, { withFileTypes: true })
        .sort((left, right) => compareNames(left.name, right.name));
    for (const entry of entries) {
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) files.push(...walkFiles(absolute, relative));
        else if (entry.isFile()) files.push(relative);
        else throw new Error(`Build output contains a non-regular entry: ${relative}`);
    }
    return files;
}

function hashArtifact(output) {
    const digest = crypto.createHash('sha256');
    let bytes = 0;
    const files = walkFiles(output).filter(file => file !== '_build.json');
    for (const relative of files) {
        const content = fs.readFileSync(path.join(output, relative));
        const fileHash = crypto.createHash('sha256').update(content).digest('hex');
        bytes += content.length;
        digest.update(relative, 'utf8');
        digest.update('\0');
        digest.update(fileHash, 'ascii');
        digest.update('\0');
        digest.update(String(content.length), 'ascii');
        digest.update('\n');
    }
    return { sha256: digest.digest('hex'), fileCount: files.length, bytes };
}

function writeMetadata(root, output, notes, search, serviceWorker) {
    const revision = process.env.GITHUB_SHA || gitValue(root, ['rev-parse', 'HEAD']);
    const sourceTimestamp = process.env.SOURCE_DATE_EPOCH
        ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString()
        : gitValue(root, ['show', '-s', '--format=%cI', revision]);
    const metadata = {
        schemaVersion: 1,
        artifact: hashArtifact(output),
        source: {
            revision,
            timestamp: sourceTimestamp
        },
        generator: {
            subjects: notes.subjects,
            sections: notes.sections,
            search: {
                entries: search.entries,
                bytes: search.bytes,
                version: search.version
            },
            serviceWorker: {
                version: serviceWorker.version,
                shellEntries: serviceWorker.shell.length
            }
        }
    };
    fs.writeFileSync(path.join(output, '_build.json'), `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
    return metadata;
}

function updateSubjectStatus(home, subject, active) {
    const page = subject.page.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // The badge can contain an icon span. Match the entire badge, not just
    // its first closing span, or the icon leaves orphan text in the card.
    const badge = '<span class="status-badge[^>]*>(?:<span\\b[^>]*>[\\s\\S]*?<\\/span>\\s*)?[^<]*<\\/span>';
    const pattern = new RegExp('(<a\\b[^>]*href="' + page + '"[^>]*class="subject-card"(?:(?!<\\/a>)[\\s\\S])*?)(' + badge + ')([\\s\\S]*?<\\/a>)');
    const status = active ? '<span class="status-badge status-active">Активно</span>' : '<span class="status-badge">Готовится</span>';
    return home.replace(pattern, '$1' + status + '$3');
}

function build(options) {
    const root = path.resolve(options.root);
    const output = path.resolve(options.output);
    const config = readConfig(options.config || CONFIG_PATH);
    SignalBuild.build(root);
    resetOutput(root, output);
    const copied = copyPublicFiles(root, output, config);
    const firebaseSource = fs.readFileSync(path.join(root, 'firebase-config.js'), 'utf8');
    const apiKey = firebaseSource.match(/\bapiKey:\s*"([\w-]+)"/)[1];
    const database = firebaseSource.match(/\bdatabaseURL:\s*"(https:\/\/[\w.-]+)\/?"/)[1];
    const projectId = firebaseSource.match(/\bprojectId:\s*"([\w-]+)"/)[1];
    const appId = firebaseSource.match(/\bappId:\s*"([\w:-]+)"/)[1];
    const visitScript = '<script defer src="/single-visit.js?v=20261203-2" data-api-key="' + apiKey +
        '" data-database="' + database + '" data-project-id="' + projectId + '" data-app-id="' + appId + '"></script>';
    const notes = NotesBuilder.build({ root, output });
    // Note generation can read source HTML again, reintroducing checkout line
    // endings. Normalize those generated pages before any manifest/hash reads.
    for (const file of walkFiles(output)) {
        const absolute = path.join(output, file);
        const content = fs.readFileSync(absolute);
        const normalized = normalizePublicText(file, content);
        if (normalized !== content) fs.writeFileSync(absolute, normalized);
    }
    for (const file of readerScripts) {
        const asset = path.join(output, file);
        fs.writeFileSync(asset, compileReaderScript(fs.readFileSync(asset, 'utf8')));
    }
    // Keep the offline shortcut picker and its styling in one on-demand request.
    const picker = path.join(output, 'home-quick-editor.js');
    const pickerStyle = fs.readFileSync(path.join(output, 'styles/home-quick-editor.css'), 'utf8');
    const installStyle = '(() => { const s = document.createElement("style"); s.id = "homeQuickEditorStyle"; s.textContent = ' + JSON.stringify(pickerStyle) + '; document.head.append(s); })();\n';
    fs.writeFileSync(picker, installStyle + fs.readFileSync(picker, 'utf8'));
    // Invalidate only the changed reading utilities. Existing service workers
    // may still hold earlier query-versioned copies during a deployment.
    const transitionStyle = fs.readFileSync(path.join(output, 'styles/page-transitions.css'), 'utf8');
    for (const file of walkFiles(output).filter(file => file.endsWith('.html'))) {
        // The defense is a self-contained recording. Extra scripts or rewrites
        // inside the captured reader would change the verified performance.
        if (file === 'presentation/index.html') continue;
        const absolute = path.join(output, file);
        const html = fs.readFileSync(absolute, 'utf8');
        const updated = html.replace(/((?:src|href)=["'](?:(?:note-runtime|settings|bookmarks|script|print-export|experimental-reader|home-dashboard)\.js|constructor\/(?:index|publication)\.(?:js|css)|styles\/(?:copy-blocks|home-dashboard|print)\.css|styles\/site\/(?:reader|index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261006-1$2')
            .replace(/(src=["'](?:note-runtime|print-export)\.js)\?v=20261006-1(["'])/g, '$1?v=20261007-1$2')
            .replace(/((?:src|href)=["'](?:settings\.js|home-dashboard\.js|styles\/home-dashboard\.css))\?v=20261006-1(["'])/g, '$1?v=20261009-1$2')
            .replace(/((?:src|href)=["'](?:script\.js|home-dashboard\.js|styles\/home-dashboard\.css|styles\/site\/index\.css))\?v=202610(?:06-1|09-1)(["'])/g, '$1?v=20261009-2$2')
            .replace(/(src=["']script\.js)\?v=20261009-2(["'])/g, '$1?v=20261009-4$2')
            // Matcenter owns its version in source HTML. Do not downgrade a
            // new feature to a stale service-worker cache key.
            .replace(/(src=["']note-runtime\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261009-4$2')
            .replace(/(src=["'](?:note-runtime|print-export)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261010-2$2')
            .replace(/((?:src|href)=["'](?:styles\/copy-blocks\.css|style-new\.css|styles\/site\/reader\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261010-2$2')
            .replace(/(src=["']firebase-analytics\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261009-4$2')
            .replace(/(src=["'](?:note-runtime\.js|constructor\/(?:index|model|renderer)\.js))(?:\?[^"']*)?(["'])/g, '$1?v=20261014-1$2')
            .replace(/(src=["'](?:(?:note-runtime|script|knowledge-check|english-ui)\.js|constructor\/index\.js))(?:\?[^"']*)?(["'])/g, '$1?v=20261015-1$2')
            .replace(/((?:src|href)=["'](?:(?:note-runtime|knowledge-check)\.js|styles\/site\/(?:reader|index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261016-1$2')
            .replace(/((?:src|href)=["'](?:(?:note-runtime|print-export)\.js|styles\/print\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261016-3$2')
            .replace(/(href=["'](?:style-new|styles\/typography)\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261016-4$2')
            .replace(/((?:src|href)=["'](?:(?:note-runtime|account|bookmarks|personal-notes)\.js|styles\/(?:site\/index|home-dashboard)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261018-1$2')
            .replace(/(src=["']home-dashboard\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261114-2$2')
            .replace(/(src=["'](?:note-runtime|print-export)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261113-1$2')
            .replace(/(href=["'](?:styles\/copy-blocks|style-new)\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261113-2$2')
            .replace(/((?:src|href)=["'](?:script\.js|styles\/site\/(?:reader|index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261113-3$2')
            .replace(/((?:src|href)=["'](?:note-runtime\.js|styles\/print\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261113-4$2')
            .replace(/(src=["']print-export\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261113-5$2')
            .replace(/(src=["']note-runtime\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261114-2$2')
            .replace(/(src=["']account\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261117-contests$2')
            .replace(/(src=["'](?:script|note-runtime|print-export|russian-ege|duty\/view)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261121-2$2')
            .replace(/((?:src|href)=["'](?:(?:script|note-runtime|print-export)\.js|styles\/(?:copy-blocks|chemistry-10-notes|print)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261121-4$2')
            .replace(/(src=["']experimental-reader\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261122-1$2')
            .replace(/(src=["']print-export\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261122-3$2')
            .replace(/((?:src|href)=["'](?:(?:script|search|bookmarks)\.js|styles\/site\/(?:reader|index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261122-4$2')
            .replace(/(src=["'](?:note-runtime|english-ui|settings)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261123-3$2')
            .replace(/(href=["']constructor\/index\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261123-1$2')
            .replace(/(href=["']styles\/home-dashboard\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261126-3$2')
            .replace(/(href=["']styles\/site\/index\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261123-3$2')
            .replace(/((?:src|href)=["'](?:(?:note-runtime|experimental-reader|english-ui|settings|script|print-export|constructor\/index)\.js|(?:style-new|styles\/(?:typography|english|site\/(?:reader|index))|constructor\/index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261123-4$2')
            .replace(/((?:src|href)=["'](?:(?:note-runtime|experimental-reader|english-ui|settings)\.js|(?:style-new|styles\/site\/index)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261123-7$2')
            .replace(/(href=["']style-new\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261123-tech-book$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:account|firebase-config|note-runtime)\.js|styles\/site\/(?:index|reader)\.css|constructor\/(?:index\.css|(?:index|model|review)\.js)))(?:\?[^"']*)?(["'])/g, '$1?v=20261126-2$2');
        let published = updated
            .replace(/(href=["'](?:\.\.\/)?styles\/site\/(?:index|reader|features)\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261127-1$2')
            .replace(/(src=["'](?:\.\.\/)?(?:experimental-reader|script|bookmarks|search|search-text)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261130-1$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:script|experimental-reader|search|bookmarks|print-export)\.js|styles\/(?:bookmarks|site\/reader)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261204-1$2')
            .replace(/(src=["'](?:\.\.\/)?(?:account|settings|note-runtime)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261204-2$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:theme-bootstrap|settings|note-runtime|experimental-reader|personal-notes|script)\.js|styles\/site\/(?:index|features)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261204-4$2')
            .replace(/(src=["'](?:\.\.\/)?(?:page-transitions|script|experimental-reader|settings|account|knowledge-check|bookmarks|note-runtime)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261204-10$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:settings|english-ui|note-runtime)\.js|styles\/site\/(?:index|features)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261206-2$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:page-transitions|home-dashboard)\.js|styles\/home-dashboard\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261206-3$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:experimental-reader|search|search-text)\.js|style-new\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261208-1$2')
            .replace(/(src=["'](?:\.\.\/)?(?:english-ui|theme-bootstrap)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261214-2$2')
            .replace(/(src=["'](?:\.\.\/)?print-export\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261217-2$2')
            .replace(/(src=["'](?:\.\.\/)?(?:settings|script|experimental-reader)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261217-1$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?styles\/(?:duty|planner|tour-10-1|contests|admin|physics-forecast)\.css)(?:\?[^"']*)?(["'])/g, '$1?v=20261219-1$2')
            .replace(/((?:src|href)=["'](?:\.\.\/)?(?:(?:note-runtime|account)\.js|styles\/site\/(?:index|reader)\.css))(?:\?[^"']*)?(["'])/g, '$1?v=20261220-1$2')
            .replace(/(src=["'](?:\.\.\/)?search-text\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261223-1$2')
            .replace(/(src=["'](?:\.\.\/)?experimental-reader\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261224-1$2')
            .replace(/(src=["'](?:\.\.\/)?(?:note-runtime|search|script|knowledge-check|firebase-analytics|bookmarks|print-export|offline-library|matcenter\/runtime)\.js)(?:\?[^"']*)?(["'])/g, '$1?v=20261226-1$2');
        // The browser decides whether to take a navigation snapshot before
        // deferred scripts run. Make the opt-in available with the first bytes of HTML.
        const transitionLink = /[ \t]*<link rel="stylesheet" href="styles\/page-transitions\.css[^"]*">\n/;
        if (!file.includes('/') && transitionLink.test(published)) {
            published = published.replace(transitionLink, '').replace(/(<meta charset="UTF-8">)/i,
                (_, charset) => charset + '\n    <style data-page-transitions>\n' + transitionStyle + '    </style>');
        }
        // OfflineLibrary already ships the distribution and its fonts. Use that
        // same copy online, while raw notes opened directly from disk keep their CDN URLs.
        if (!file.includes('/') && updated.includes('cdn.jsdelivr.net/npm/katex@')) {
            published = published.replace(/((?:href|src)=["'])https:\/\/cdn\.jsdelivr\.net\/npm\/katex@[\d.]+\/dist\/(katex\.min\.(?:css|js)|contrib\/auto-render\.min\.js)(["'])/g, '$1vendor/katex/$2$3');
            if (!published.includes('cdn.jsdelivr.net/npm/')) {
                published = published.replace(/<link rel="preconnect" href="https:\/\/cdn\.jsdelivr\.net" crossorigin>/g, '');
            }
        }
        // Original standalone game packages are kept byte-exact in regular releases.
        if (process.env.ALMANION_VISIT_STANDALONE === '1' || !/^(?:games|literature)\//.test(file)) {
            published = published.replace(/<\/head>/i, visitScript + '\n</head>');
        }
        if (published !== html) fs.writeFileSync(absolute, published);
    }
    // Status follows published materials, including sections added later by the
    // editor. Do not advertise an empty subject as active.
    const homePath = path.join(output, 'index.html');
    let home = fs.readFileSync(homePath, 'utf8');
    // Reuse the published dated assignments. The homepage needs no extra
    // request or Firebase connection to show today's independent duty.
    const dutyPage = fs.readFileSync(path.join(output, 'duty-10-1.html'), 'utf8');
    const extraDuty = dutyPage.match(/<section\b[^>]*\bid="dutyExtraSchedule"[^>]*>[\s\S]*?<\/section>/);
    const extraDutyTemplate = '<template id="homeExtraDutyDays"></template>';
    if (!extraDuty || !home.includes(extraDutyTemplate)) throw new Error('Missing shared daily-duty template');
    home = home.replace(extraDutyTemplate, '<template id="homeExtraDutyDays">' + extraDuty[0] + '</template>');
    const dailyDutyScript = fs.readFileSync(path.join(root, 'home-daily-duty.js'), 'utf8').replace(/\r\n/g, '\n');
    const dailyDutyPlaceholder = '<script data-home-daily-duty></script>';
    if (!home.includes(dailyDutyPlaceholder) || /<\/script/i.test(dailyDutyScript)) throw new Error('Invalid daily-duty bootstrap');
    home = home.replace(dailyDutyPlaceholder, () => '<script data-home-daily-duty>\n' + dailyDutyScript + '</script>');
    JSON.parse(fs.readFileSync(path.join(root, 'content', 'subjects.json'), 'utf8')).forEach(subject => {
        const manifest = JSON.parse(fs.readFileSync(path.join(root, 'content', subject.id, 'manifest.json'), 'utf8'));
        home = updateSubjectStatus(home, subject, manifest.sections.length > 0);
    });
    fs.writeFileSync(homePath, home);
    // Unique file paths also bypass old workers that ignored query versions.
    const homeStyles = HomeStyles.build(output);
    const search = SearchIndex.build({
        root,
        site: output,
        output: path.join(output, 'search-index.json')
    });
    // Resolve public IDs locally in the reports. Readers never submit heading
    // text, and the admin panel need not fetch the full-text search index.
    const topics = Object.create(null);
    const topicPages = [...SearchIndex.publicPages(root), { path: 'physics-zachet.html' }, { path: 'english.html' }];
    for (const page of topicPages) {
        const source = path.join(output, page.path);
        if (!fs.existsSync(source)) continue;
        const entries = SearchIndex.parseEntries(fs.readFileSync(source, 'utf8'), page, { topicsOnly: true });
        const scope = page.path.replace(/\.html$/, '');
        topics[scope] = Object.fromEntries(entries.map(({ id, title }) => [id, title]));
    }
    fs.writeFileSync(path.join(output, 'admin-topics.json'), JSON.stringify(topics));
    DefinitionIndex.build({ root, site: output });
    OfflineLibrary.build({ root, site: output });
    Watch.build({ root, site: output });
    const serviceWorker = ServiceWorker.build({ root, site: output, assetPaths: homeStyles });
    fs.writeFileSync(path.join(output, '.nojekyll'), '', 'utf8');
    const metadata = writeMetadata(root, output, notes, search, serviceWorker);
    return { copied: copied.length, notes, search, serviceWorker, metadata, output };
}

if (require.main === module) {
    try {
        const result = build(parseArgs(process.argv.slice(2)));
        console.log(`Static site built: ${result.metadata.artifact.fileCount} files, ${result.metadata.artifact.bytes} bytes.`);
        console.log(`Artifact SHA-256: ${result.metadata.artifact.sha256}`);
    } catch (error) {
        console.error(error && error.stack || error);
        process.exitCode = 1;
    }
}

module.exports = {
    normalizePublicText,
    normalizeRelative,
    compareNames,
    parseArgs,
    readConfig,
    isDenied,
    isPublishable,
    trackedFiles,
    assertSafeOutput,
    walkFiles,
    hashArtifact,
    build,
    updateSubjectStatus
};
